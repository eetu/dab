import { describe, expect, test } from "vitest";

import { type Outline, outlinePoints, setPixels, type Shade, shadeCells } from "../src/index.ts";

const outlined = (rows: string[], spec: Outline = {}) =>
  setPixels(rows, outlinePoints(rows, spec), "K");
const shaded = (rows: string[], spec: Shade) =>
  shadeCells(rows, spec).reduce((next, [x, y, ch]) => setPixels(next, [[x, y]], ch), rows);

describe("an outline", () => {
  test("goes on the empty cells beside what is drawn, its corners only when asked", () => {
    const dot = ["...", ".A.", "..."];
    expect(outlined(dot)).toEqual([".K.", "KAK", ".K."]);
    expect(outlined(dot, { corners: true })).toEqual(["KKK", "KAK", "KKK"]);
  });

  test("inside goes on the thing's own edge, the grid's edge one too", () => {
    expect(outlined(["AAAA", "AAAA", "AAAA"], { side: "inside" })).toEqual([
      "KKKK",
      "KAAK",
      "KKKK",
    ]);
  });

  test("goes round a hole, and round one of its characters over another only when told", () => {
    expect(outlined(["AAA", "A.A", "AAA"])).toEqual(["AAA", "AKA", "AAA"]);
    const window = ["AAA", "AWA", "AA."];
    expect(outlined(window, { chars: "W" })).toEqual(window);
    expect(outlined(window, { chars: "W", over: true })).toEqual(["AKA", "KWK", "AK."]);
  });

  test("off the grid is still a cell of it, and a box takes only what is in it", () => {
    expect(outlinePoints(["A"])).toHaveLength(4);
    const box = { x: 0, y: 0, w: 3, h: 1 };
    expect(outlined(["...", ".A.", "..."], { box })).toEqual([".K.", ".A.", "..."]);
  });
});

describe("shading", () => {
  test("goes in bands down each column, from where the thing begins on it", () => {
    const hull = [".AA.", "AAAA", "AAAA", "AAAA", ".AA."];
    expect(shaded(hull, { bands: "LMD" })).toEqual([".LL.", "LLLL", "MMMM", "DDDD", ".DD."]);
  });

  test("comes from any side, a corner too", () => {
    expect(shaded(["AAAA"], { bands: "LD", from: "right" })).toEqual(["DDLL"]);
    const square = ["AAAA", "AAAA", "AAAA", "AAAA"];
    const corner = shaded(square, { bands: "LD", from: "top-left" });
    expect(corner[0].slice(0, 3)).not.toContain("D".repeat(3));
    expect([corner[0][0], corner[1][1], corner[2][2], corner[3][3]].join("")).toBe("LLDD");
    const other = shaded(square, { bands: "LD", from: "bottom-right" });
    expect([other[0][0], other[1][1], other[2][2], other[3][3]].join("")).toBe("DDLL");
  });

  test("has bands as wide as told, and leaves those of a dot", () => {
    const line = ["A", "A", "A", "A", "A", "A"];
    const rows = shaded(line, { bands: "L.D", widths: [1, 4, 1] });
    expect(rows.join("")).toBe("LAAAAD");
  });

  test("is of its characters alone, measured past what else is there, and only in its box", () => {
    const hull = ["KKK", "AAA", "AWA", "AAA", "AAA", "KKK"];
    const rows = shaded(hull, { bands: "LD", chars: "A" });
    expect(rows).toEqual(["KKK", "LLL", "LWL", "DDD", "DDD", "KKK"]);
    const box = { x: 0, y: 3, w: 1, h: 2 };
    expect(
      shaded(hull, { bands: "LD", box })
        .map((r) => r[0])
        .join(""),
    ).toBe("KAALDK");
  });
});
