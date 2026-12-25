// A thing drawn from any of its sides: the same voxels, seen as that side is seen, and turned back
// exactly as it was.
import { describe, expect, test } from "vitest";

import {
  drawnFrom,
  mirrorSide,
  type Side,
  SIDES,
  sideSeen,
  sliceFrom,
  type Spot,
  spotFrom,
  type SpriteFile,
  stackSlices,
  toJson,
  WAYS,
} from "../src/index.ts";

/** Two across, two high, two deep, every voxel its own. The front grid is AB over CD. */
const box = (): SpriteFile => ({
  name: "box",
  w: 2,
  h: 2,
  palette: Object.fromEntries([..."ABCDEFGH"].map((ch, i) => [ch, `#0000${i}0`])),
  frames: [["AB", "CD"]],
  slices: [{ frames: [["EF", "GH"]] }],
});

describe("drawn from a side", () => {
  test("the grid is that side as it is seen, and the slices go away from the viewer", () => {
    const grids = (side: Side) => {
      const s = drawnFrom(box(), side);
      return [s.frames[0], ...s.slices!.map((l) => l.frames[0])];
    };
    expect(grids("front")).toEqual([
      ["AB", "CD"],
      ["EF", "GH"],
    ]);
    expect(grids("back")).toEqual([
      ["FE", "HG"],
      ["BA", "DC"],
    ]);
    expect(grids("right")).toEqual([
      ["BF", "DH"],
      ["AE", "CG"],
    ]);
    expect(grids("left")).toEqual([
      ["EA", "GC"],
      ["FB", "HD"],
    ]);
    expect(grids("top")).toEqual([
      ["EF", "AB"],
      ["GH", "CD"],
    ]);
    expect(grids("bottom")).toEqual([
      ["CD", "GH"],
      ["AB", "EF"],
    ]);
  });

  test("turned from any side to any other and back, the file is what it was", () => {
    for (const way of WAYS) {
      const s = stackSlices(box(), way);
      for (const a of SIDES) {
        for (const b of SIDES) {
          const there = drawnFrom(drawnFrom(s, a), b, a);
          expect(toJson(there)).toBe(toJson(drawnFrom(s, b)));
          expect(
            toJson(drawnFrom(there, { back: "front", down: "top", left: "right" }[way] as Side, b)),
          ).toBe(toJson(s));
        }
      }
    }
  });

  test("a voxel is found again from every side", () => {
    const at = { w: 2, h: 2, d: 2 };
    for (const a of SIDES) {
      const from = drawnFrom(box(), a);
      for (const b of SIDES) {
        const to = drawnFrom(box(), b);
        const cell = (s: SpriteFile, { slice, x, y }: Spot) =>
          [s.frames, ...s.slices!.map((l) => l.frames)][slice][0][y][x];
        for (let i = 0; i < 8; i++) {
          const spot = { slice: i & 1, x: (i >> 1) & 1, y: i >> 2 };
          expect(cell(to, spotFrom(a, b, at, spot))).toBe(cell(from, spot));
        }
      }
    }
  });

  test("a half of it is the same half from every side", () => {
    for (const from of SIDES) {
      for (const half of SIDES) {
        const there = mirrorSide(drawnFrom(box(), from), sideSeen(half, from)).body;
        expect(toJson(drawnFrom(there, "front", from))).toBe(toJson(mirrorSide(box(), half).body));
      }
    }
  });

  test("a flat one, or one with parts, stays as it is", () => {
    const { slices: _, ...flat } = box();
    expect(drawnFrom(flat, "top")).toBe(flat);
    const parted = { ...box(), parts: [{ name: "p", x: 0, y: 0, use: "q" }] };
    expect(drawnFrom(parted, "back")).toBe(parted);
    expect(drawnFrom(flat, "back").frames[0]).toEqual(["BA", "DC"]);
    expect(drawnFrom(parted, "right")).toBe(parted);
    expect(sliceFrom(box(), "back", 0)).toBe(1);
    expect(sliceFrom(box(), "right", 0)).toBe(0);
  });
});
