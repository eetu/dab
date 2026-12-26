// One side made the mirror image of the other: the same sides whichever way the slices are cut,
// and, since an earlier version, only what was drawn.
import { describe, expect, test } from "vitest";

import {
  flipBody,
  HALVES,
  halvesOf,
  mirrorCells,
  mirrorSide,
  opposite,
  recutSlices,
  SIDES,
  sidesOf,
  type SpriteFile,
  unlike,
  voxelsOf,
  WAYS,
} from "../src/index.ts";

const PALETTE = { R: "#ff0000", G: "#00ff00", B: "#0000ff" };
const flat = (...rows: string[]): SpriteFile => ({
  name: "flat",
  w: rows[0].length,
  h: rows.length,
  palette: PALETTE,
  frames: [rows],
});
/** Three across, two high, three deep, no two of its sides alike. */
const box = (): SpriteFile => ({
  ...flat("R.G", "BBB"),
  slices: [{ frames: [["G..", "R.B"]] }, { frames: [["BR.", "..G"]] }],
});

describe("mirroring", () => {
  test("a half goes over the other, its holes too, and the middle stays", () => {
    const done = mirrorSide(flat("R.B.G", "..BGG"), "left");
    expect(done.body.frames[0]).toEqual(["R.B.R", "..B.."]);
    expect(done).toMatchObject({ changed: 3, over: 3, off: 0 });
    expect(mirrorSide(flat("RG", "B."), "bottom").body.frames[0]).toEqual(["B.", "B."]);
  });

  test("about a middle of its own, what falls off the grid is counted", () => {
    const done = mirrorSide(flat("RGB..."), "left", { at: 2.5 });
    expect(done.body.frames[0]).toEqual(["RGBBGR"]);
    expect(mirrorSide(flat("RGB."), "right", { at: 0.5 })).toMatchObject({ off: 1 });
  });

  test("a side is the same side of the thing however it is cut", () => {
    expect(sidesOf(flat("RG"))).toEqual(["left", "right"]);
    expect(sidesOf(box())).toEqual(SIDES);
    for (const side of SIDES) {
      const want = voxelsOf(mirrorSide(box(), side).body).px;
      expect(want).not.toEqual(voxelsOf(box()).px);
      for (const way of WAYS)
        expect(voxelsOf(mirrorSide(recutSlices(box(), way), side).body).px).toEqual(want);
    }
    expect(SIDES.map(opposite)).toEqual(["right", "left", "bottom", "top", "back", "front"]);
  });

  test("since a version, only what was drawn goes over, and the other side keeps its own", () => {
    const was = flat("GB..BR");
    const now = flat("RB..GR");
    // The left drew an R; the right drew a G, which nothing on the left answers.
    const done = mirrorSide(now, "left", { since: was });
    expect(done).toMatchObject({ changed: 0, kept: 1 });
    const both = mirrorSide(flat("BB..GR"), "left", { since: was });
    expect(both.body.frames[0]).toEqual(["BB..GB"]);
    const deep = { ...box(), slices: [{ frames: [["G..", "R.B"]] }, { frames: [["GR.", "..G"]] }] };
    for (const way of WAYS)
      expect(mirrorSide(deep, "back", { since: recutSlices(box(), way) })).toMatchObject({
        changed: 1,
      });
  });

  test("only the cells asked for are taken", () => {
    const done = mirrorSide(flat("RGBB.."), "left", { only: (x) => x === 1 });
    expect(done.body.frames[0]).toEqual(["RGBBG."]);
  });

  test("a flip turns the slices over with the grid", () => {
    const { frames, slices } = flipBody(box(), "h");
    expect(frames[0]).toEqual(["G.R", "BBB"]);
    expect(slices?.map((l) => l.frames[0][0])).toEqual(["..G", ".RB"]);
  });
});

describe("mirroring what is drawn", () => {
  const at = (x: number, y: number, slice = 0) => ({ slice, x, y });

  test("the cells drawn go onto their images, and nothing else does", () => {
    const s = flat("RB..G", "..R..");
    const done = mirrorCells(s, ["left-right"], 0, [at(0, 0)]);
    expect(done.body.frames[0]).toEqual(["RB..R", "..R.."]);
    expect(done.changed).toEqual([at(4, 0)]);
    expect(mirrorCells(done.body, ["left-right"], 0, [at(0, 0)]).body).toBe(done.body);
  });

  test("a hole goes over too, and what is off the grid goes nowhere", () => {
    const s = flat(".B..G");
    expect(mirrorCells(s, ["left-right"], 0, [at(0, 0), at(-1, 0)]).body.frames[0]).toEqual([
      ".B...",
    ]);
  });

  test("a cell drawn on both halves stays as drawn on each", () => {
    const s = flat("RG", "B.");
    const both = [at(0, 0), at(1, 0)];
    expect(mirrorCells(s, ["left-right"], 0, both).body).toBe(s);
    expect(mirrorCells(s, ["left-right"], 0, [...both, at(0, 1)]).body.frames[0]).toEqual([
      "RG",
      "BB",
    ]);
  });

  test("over two halves at once there are three images", () => {
    const s = flat("R..", "...", "...");
    expect(mirrorCells(s, ["left-right", "top-bottom"], 0, [at(0, 0)]).body.frames[0]).toEqual([
      "R.R",
      "...",
      "R.R",
    ]);
  });

  test("an image can be refused by what is there", () => {
    const s = flat("RR.GB");
    const onto = (_: unknown, ch: string) => ch === "G";
    expect(mirrorCells(s, ["left-right"], 0, [at(0, 0), at(1, 0)], onto).body.frames[0]).toEqual([
      "RR.RB",
    ]);
  });

  test("the halves are the thing's own, however it is cut", () => {
    expect(halvesOf(flat("RG", "RG"))).toEqual(["left-right", "top-bottom"]);
    expect(halvesOf(box())).toEqual(HALVES);
    for (const halves of HALVES) {
      const [from] = halves.split("-") as [(typeof SIDES)[number]];
      const whole = voxelsOf(mirrorSide(box(), from).body).px;
      for (const way of WAYS) {
        const s = recutSlices(box(), way);
        const apart = unlike(s, halves);
        expect(apart).toHaveLength(mirrorSide(s, from).changed);
        const { body } = mirrorCells(s, [halves], 0, apart);
        expect(voxelsOf(body).px).toEqual(whole);
        expect(unlike(body, halves)).toEqual([]);
      }
    }
  });

  test("only the frame drawn on is mirrored", () => {
    const s = { ...flat("R."), frames: [["R."], ["R."]] };
    expect(mirrorCells(s, ["left-right"], 1, [at(0, 0)]).body.frames).toEqual([["R."], ["RR"]]);
    expect(unlike(s, "left-right", 1)).toEqual([at(0, 0)]);
  });
});
