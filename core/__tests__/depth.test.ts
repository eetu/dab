// Parts in depth: a part stands on a slice of its parent, with all its own slices, whichever way
// either is cut; and it stays where it was as its parent is cut or turned another way.
import { describe, expect, test } from "vitest";

import {
  addPart,
  addSlice,
  assembly,
  depthOf,
  drawnFrom,
  type Flip,
  fromJson,
  groupBox,
  layers,
  moveParts,
  type Part,
  recutSlices,
  removeSlice,
  SIDES,
  solidsOf,
  type SpriteBody,
  type SpriteFile,
  toJson,
  uncuttable,
  validateSprite,
  voxelAt,
  type Voxels,
  voxelsOf,
  WAYS,
  wordOf,
} from "../src/index.ts";

const RED = wordOf("#ff0000");

/** `w` × `h` × `deep` with every voxel a colour of its own. */
const block = (name: string, w: number, h: number, deep: number, from = 33): SpriteFile => {
  const ch = (n: number) => String.fromCharCode(from + n + (from + n >= 46 ? 1 : 0));
  const grid = (k: number) =>
    Array.from({ length: h }, (_, y) =>
      Array.from({ length: w }, (_, x) => ch((k * h + y) * w + x)).join(""),
    );
  const all = Array.from({ length: deep }, (_, k) => grid(k));
  return {
    ...{ name, w, h, frames: [all[0]] },
    palette: Object.fromEntries(
      [...all.flat().join("")].map((c) => [c, `#${c.charCodeAt(0).toString(16)}00${w}${h}`]),
    ),
    ...(deep > 1 && { slices: all.slice(1).map((rows) => ({ frames: [rows] })) }),
  };
};

/** A shell five across, four high and six deep, with nothing but its corners drawn. */
const shell = (parts: Part[]): SpriteFile => {
  const empty = [".....", ".....", ".....", "....."];
  const ends = ["R...R", ".....", ".....", "R...R"];
  return {
    ...{ name: "shell", w: 5, h: 4, palette: { R: "#ff0000" }, frames: [ends] },
    slices: [empty, empty, empty, empty, ends].map((rows) => ({ frames: [rows] })),
    parts,
  };
};

const SEAT = block("seat", 2, 3, 2);
const DASH: SpriteFile = { ...block("dash", 2, 1, 3, 70), stack: "left" };
const FLOOR: SpriteFile = { ...block("floor", 3, 2, 1, 90), stack: "down" };
const SHEET: Record<string, SpriteFile> = { seat: SEAT, dash: DASH, floor: FLOOR };
const resolve = (name: string) => SHEET[name] ?? null;
const inline = ({ name: _, stack: __, ...body }: SpriteFile): SpriteBody => body;

const FLIPS: (Flip | undefined)[] = [undefined, "h", "v", "d", "hv", "hd", "vd", "hvd"];

const CAR = shell([
  { name: "seat_r", x: 1, y: 1, z: 1, use: "seat" },
  { name: "seat_l", x: 1, y: 1, z: 3, flip: "d", use: "seat" },
  { name: "dash", x: 3, y: -1, z: 1, flip: "h", use: "dash" },
  { name: "floor", x: 0, y: 3, z: 4, behind: true, use: "floor" },
  {
    ...{ name: "door", x: -1, y: 0, z: -1, ...inline(block("door", 2, 2, 2, 40)) },
    parts: [{ name: "knob", x: 1, y: 1, z: 1, ...inline(block("knob", 1, 1, 2, 110)) }],
  },
]);

/** Half a turn about its height. */
const about = (v: Voxels): Uint32Array => {
  const out = new Uint32Array(v.px.length);
  for (let z = 0; z < v.d; z++)
    for (let y = 0; y < v.h; y++)
      for (let x = 0; x < v.w; x++)
        out[(z * v.h + y) * v.w + x] = voxelAt(v, v.w - 1 - x, y, v.d - 1 - z);
  return out;
};

describe("a part in depth", () => {
  test("stands on its slice of the parent, all its own slices behind", () => {
    const s = shell([{ name: "seat", x: 1, y: 1, z: 2, use: "seat" }]);
    const v = voxelsOf(s, { resolve });
    expect([v.w, v.h, v.d, v.x, v.y, v.z]).toEqual([5, 4, 6, 0, 0, 0]);
    const seat = voxelsOf(SEAT);
    // Slice 2 is the fourth voxel from the back of six; the seat's front is there.
    expect(voxelAt(v, 1, 1, 3)).toBe(voxelAt(seat, 0, 0, 1));
    expect(voxelAt(v, 2, 3, 2)).toBe(voxelAt(seat, 1, 2, 0));
    expect(voxelAt(v, 1, 1, 4)).toBe(0);
    expect(voxelAt(v, 0, 0, 5)).toBe(RED);
  });

  test("without a z it is on the parent's own grid, as a flat one always was", () => {
    const s = shell([{ name: "seat", x: 1, y: 0, use: "seat" }]);
    expect(assembly(s, 0, { resolve }).px[1]).toBe(wordOf(SEAT.palette[SEAT.frames[0][0][0]]));
    expect(
      assembly({ ...s, parts: [{ ...s.parts![0], z: 1 } as Part] }, 0, { resolve }).px[1],
    ).toBe(0);
  });

  test("past the parent, and the voxels say where the parent's own begin", () => {
    const s = shell([{ name: "bar", x: 1, y: -2, z: -3, use: "seat" }]);
    const v = voxelsOf(s, { resolve });
    expect([v.w, v.h, v.d]).toEqual([5, 6, 9]);
    expect([v.x, v.y, v.z]).toEqual([0, 2, 0]);
    expect(voxelAt(v, 0, 2, 5)).toBe(RED);
    expect(voxelAt(v, 1, 0, 8)).toBe(voxelAt(voxelsOf(SEAT), 0, 0, 1));
    expect(groupBox(s, resolve)).toEqual({ x: 0, y: -2, w: 5, h: 6 });
  });

  test("a sprite cut another way stands the same in it", () => {
    for (const way of WAYS) {
      const s = shell([{ name: "seat", x: 1, y: 1, z: 2, use: "seat" }]);
      const as = (name: string) => (name === "seat" ? recutSlices(SEAT, way) : null);
      expect(voxelsOf(s, { resolve: as })).toEqual(voxelsOf(s, { resolve }));
    }
  });

  test("mirrored front for back, its slices go the other way", () => {
    const s = (flip?: Flip) =>
      voxelsOf(shell([{ name: "seat", x: 1, y: 1, z: 2, flip, use: "seat" }]), { resolve });
    expect(voxelAt(s("d"), 1, 1, 3)).toBe(voxelAt(s(), 1, 1, 2));
    expect(voxelAt(s("d"), 1, 1, 2)).toBe(voxelAt(s(), 1, 1, 3));
    expect(voxelAt(s("hvd"), 1, 1, 2)).toBe(voxelAt(s(), 2, 3, 3));
  });

  test("apart, each body is itself, where it stands from the parent's corner", () => {
    const solids = solidsOf(CAR, { resolve });
    expect(solids.map(({ path }) => path.join("/"))).toEqual([
      ...["floor", "", "seat_r", "seat_l", "dash", "door", "door/knob"],
    ]);
    const at = Object.fromEntries(solids.map(({ path, x, y, z }) => [path.join("/"), [x, y, z]]));
    expect(at[""]).toEqual([0, 0, 0]);
    expect(at.seat_r).toEqual([1, 1, 3]);
    expect(at.seat_l).toEqual([1, 1, 1]);
    // Two deep from a slice before the front; the knob from its second slice on.
    expect(at.door).toEqual([-1, 0, 5]);
    expect(at["door/knob"]).toEqual([0, 1, 4]);
    expect(solids[2].voxels.px).toEqual(voxelsOf(SEAT).px);
    expect([solids[4].voxels.w, solids[4].voxels.d]).toEqual([3, 2]);
  });

  test("each slice drawn flat is that slice of the voxels", () => {
    for (const way of WAYS) {
      const s = recutSlices(CAR, way, resolve);
      const v = voxelsOf(s, { resolve });
      const box = groupBox(s, resolve);
      const own = { back: [v.x, v.y], down: [v.x, v.z], left: [v.d - v.z - s.w, v.y] }[way];
      for (let n = 0; n < depthOf(s); n++) {
        const flat = assembly(s, 0, { resolve, slice: n });
        for (let y = 0; y < box.h; y++)
          for (let x = 0; x < box.w; x++) {
            const [gx, gy] = [x + box.x + own[0], y + box.y + own[1]];
            const there =
              way === "down"
                ? voxelAt(v, gx, v.y + n, gy)
                : way === "left"
                  ? voxelAt(v, v.x + depthOf(s) - 1 - n, gy, v.d - 1 - gx)
                  : voxelAt(v, gx, gy, v.z + depthOf(s) - 1 - n);
            expect(flat.px[y * box.w + x]).toBe(there);
          }
      }
    }
  });

  test("a whole subject mirrored takes its parts along on every axis", () => {
    const front = layers(CAR, 0, { resolve, flip: "hd", slice: 1 });
    const back = layers(CAR, 0, { resolve, slice: 4 });
    expect(front.map(({ path }) => path)).toEqual(back.map(({ path }) => path));
    const at = (all: typeof front, name: string) => all.find((l) => l.path[0] === name)!;
    expect(at(front, "seat_l").x).toBe(5 - at(back, "seat_l").x - 2);
    expect(at(front, "seat_l").flip).toBe("h");
  });
});

describe("parts go with their parent", () => {
  test("cut another way, every voxel is where it was, and back again so is every row", () => {
    for (const was of WAYS) {
      const s = recutSlices(CAR, was, resolve);
      for (const way of WAYS) {
        const there = recutSlices(s, way, resolve);
        expect(voxelsOf(there, { resolve })).toEqual(voxelsOf(CAR, { resolve }));
        expect(validateSprite(there)).toEqual([]);
        expect(toJson(recutSlices(there, was, resolve))).toBe(toJson(s));
      }
    }
  });

  test("however each part is mirrored", () => {
    for (const flip of FLIPS) {
      for (const use of ["seat", "dash", "floor"]) {
        const s = shell([{ name: "p", x: 1, y: 2, z: 1, flip, use }]);
        for (const side of SIDES) {
          const seen = drawnFrom(s, side, "front", resolve);
          expect(toJson(drawnFrom(seen, "front", side, resolve))).toBe(toJson(s));
        }
        for (const way of WAYS)
          expect(voxelsOf(recutSlices(s, way, resolve), { resolve })).toEqual(
            voxelsOf(s, { resolve }),
          );
      }
    }
  });

  test("seen from behind, it is turned about whole", () => {
    for (const from of ["front", "right", "top"] as const) {
      const s = drawnFrom(CAR, from, "front", resolve);
      const behind = { front: "back", right: "left", top: "bottom" }[from] as "back";
      const v = voxelsOf(s, { resolve });
      const w = voxelsOf(drawnFrom(s, behind, from, resolve), { resolve });
      if (from !== "top") expect(w.px).toEqual(about(v));
      expect(toJson(drawnFrom(drawnFrom(s, behind, from, resolve), from, behind, resolve))).toBe(
        toJson(s),
      );
    }
  });

  test("but not with one that is not here, as how deep that is nobody knows", () => {
    const s = shell([{ name: "p", x: 0, y: 0, use: "gone" }]);
    expect(uncuttable(s, resolve)).toContain("gone");
    expect(recutSlices(s, "down", resolve)).toBe(s);
    expect(drawnFrom(s, "back", "front", resolve)).toBe(s);
    expect(uncuttable(CAR, resolve)).toBeNull();
  });

  test("a slice put in before one moves it back, and taken out brings it on", () => {
    const at = (s: SpriteBody) => s.parts!.map((p) => p.z ?? 0);
    expect(at(CAR)).toEqual([1, 3, 1, 4, -1]);
    expect(at(addSlice(CAR, 1))).toEqual([1, 4, 1, 5, -1]);
    expect(at(addSlice(CAR, 0))).toEqual([2, 4, 2, 5, -1]);
    expect(at(removeSlice(CAR, 2))).toEqual([1, 2, 1, 3, -1]);
    expect(removeSlice(CAR, 9)).toBe(CAR);
  });

  test("moved a slice, and added on one", () => {
    const moved = moveParts(CAR, [["seat_r"], ["dash"]], 0, 1, -1);
    expect(moved.parts!.map((p) => [p.y, p.z])).toEqual([
      ...[
        [2, undefined],
        [1, 3],
        [0, undefined],
        [3, 4],
        [0, -1],
      ],
    ]);
    const { node, name } = addPart(CAR, { use: "seat", x: 1, y: 1, z: 2, flip: "hd" });
    expect(name).toBe("seat");
    expect(node.parts!.at(-1)).toEqual({ name, x: 1, y: 1, z: 2, flip: "hd", use: "seat" });
  });
});

describe("in the file", () => {
  test("a borrowed part's slice and mirroring are on its one line", () => {
    const text = toJson(CAR);
    expect(text).toContain(
      '{ "name": "seat_l", "x": 1, "y": 1, "z": 3, "flip": "d", "use": "seat" }',
    );
    const read = fromJson(text);
    expect("sprite" in read && read.sprite).toEqual(CAR);
    expect(validateSprite(CAR)).toEqual([]);
  });

  test("a part has slices in step with its own frames, and no way of its own for them to go", () => {
    const door = CAR.parts![4] as Part & SpriteBody;
    const with_ = (p: object) => validateSprite({ ...CAR, parts: [{ ...door, ...p }] });
    expect(with_({})).toEqual([]);
    expect(with_({ stack: "down" })).toEqual([
      "part door: only the sprite itself says which way slices stack",
    ]);
    expect(with_({ slices: [{ frames: [] }] })[0]).toContain("part door, slice 1");
    expect(with_({ z: 0.5 })).toEqual(["part door: z must be a whole number of slices"]);
    for (const flip of ["dh", "", "hh", "x"]) expect(with_({ flip })[0]).toContain("flip must be");
  });
});
