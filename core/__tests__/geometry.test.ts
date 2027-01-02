import { describe, expect, test } from "vitest";

import {
  addLine,
  duplicateFrame,
  removeLine,
  resizeSprite,
  setPixel,
  setPixels,
  type SpriteFile,
  validateSprite,
} from "../src/index.ts";
import { sprite } from "./fixtures.ts";

describe("pixels", () => {
  test("setPixel replaces one cell and leaves the row's length alone", () => {
    const frame = ["....", "...."];
    const out = setPixel(frame, 2, 1, "A");
    expect(out[1]).toBe("..A.");
    expect(out[0]).toBe("....");
    expect(out[1].length).toBe(4);
  });

  test("writing off the edge is a no-op, not a ragged row", () => {
    const frame = ["...."];
    expect(setPixel(frame, 9, 0, "A")).toBe(frame);
    expect(setPixel(frame, 0, -1, "A")).toBe(frame);
  });

  test("an edit that changes nothing returns the same array", () => {
    // The editor's undo stack pushes on identity, so a no-op stroke must not
    // fill history with copies of the same frame.
    const frame = ["A..."];
    expect(setPixel(frame, 0, 0, "A")).toBe(frame);
    expect(setPixels(frame, [[0, 0]], "A")).toBe(frame);
  });

  test("setPixels writes a whole stroke at once", () => {
    const out = setPixels(
      ["....", "...."],
      [
        [0, 0],
        [1, 1],
        [9, 9],
      ],
      "A",
    );
    expect(out).toEqual(["A...", ".A.."]);
  });
});

describe("resize", () => {
  const s = sprite(["AB", "CD"], { A: "#000000", B: "#111111", C: "#222222", D: "#333333" });

  test("growing pads with transparent and keeps the art where it was", () => {
    const out = resizeSprite(s, 4, 3);
    expect(out.frames[0]).toEqual(["AB..", "CD..", "...."]);
    expect(out.w).toBe(4);
    expect(out.h).toBe(3);
  });

  test("shrinking crops rather than scaling — pixel art has no resample", () => {
    expect(resizeSprite(s, 1, 1).frames[0]).toEqual(["A"]);
  });

  test("centred growth puts the old art in the middle", () => {
    expect(resizeSprite(s, 4, 4, "center").frames[0]).toEqual(["....", ".AB.", ".CD.", "...."]);
  });

  test("every frame resizes, not just the first", () => {
    const two = duplicateFrame(s, 0);
    const out = resizeSprite(two, 3, 2);
    expect(out.frames).toHaveLength(2);
    for (const f of out.frames) expect(f.every((r) => r.length === 3)).toBe(true);
  });
});

describe("rows and columns", () => {
  const s = (): SpriteFile => ({
    ...sprite(["AB", "CD"], { A: "#000000", B: "#111111", C: "#222222", D: "#333333" }),
    variants: { rusted: {} },
    decals: { rusted: [["..", "A."]] },
    slices: [{ frames: [["BB", "AA"]] }],
    parts: [
      { name: "near", x: 0, y: 0, use: "bolt" },
      { name: "far", x: 1, y: 1, use: "bolt" },
    ],
  });
  const at = (t: SpriteFile) => t.parts!.map(({ x, y }) => [x, y]);

  test("one put in goes through every slice and decal, and moves on the parts past it", () => {
    const row = addLine(s(), "row", 1);
    expect([row.w, row.h, row.frames[0]]).toEqual([2, 3, ["AB", "..", "CD"]]);
    expect(row.slices?.[0].frames[0]).toEqual(["BB", "..", "AA"]);
    expect(row.decals?.rusted[0]).toEqual(["..", "..", "A."]);
    expect(at(row)).toEqual([
      [0, 0],
      [1, 2],
    ]);
    const column = addLine(s(), "column", 2);
    expect([column.w, column.h, column.frames[0]]).toEqual([3, 2, ["AB.", "CD."]]);
    expect(at(column)).toEqual(at(s()));
    for (const t of [row, column]) expect(validateSprite(t)).toEqual([]);
  });

  test("one put in may be a copy of another", () => {
    expect(addLine(s(), "row", 1, 0).frames[0]).toEqual(["AB", "AB", "CD"]);
    expect(addLine(s(), "column", 0, 1).frames[0]).toEqual(["BAB", "DCD"]);
  });

  test("one taken out is what was put in, and the only one stays", () => {
    for (const line of ["row", "column"] as const) {
      expect(removeLine(addLine(s(), line, 1), line, 1)).toEqual(s());
      const one = removeLine(s(), line, 0);
      expect(validateSprite(one)).toEqual([]);
      expect(removeLine(one, line, 0)).toBe(one);
      for (const none of [-1, 2]) expect(removeLine(s(), line, none)).toEqual(s());
      expect(addLine(s(), line, 3)).toEqual(s());
    }
  });
});
