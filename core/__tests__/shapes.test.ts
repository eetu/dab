// The sprite format and its edit operations. Every tool in the editor ends in
// one of these functions, so this is where a paint bug is caught — a canvas is
// the worst place to find out that flood fill leaks through a diagonal.
import { describe, expect, test } from "vitest";

import {
  brushPoints,
  charPoints,
  ellipsePoints,
  floodPoints,
  linePoints,
  rectPoints,
  samePoints,
  shapePoints,
  squareTo,
  straightTo,
  withoutCorners,
} from "../src/index.ts";

describe("shapes", () => {
  test("a line is a Bresenham run with no gaps and no doubled pixels", () => {
    const pts = linePoints(0, 0, 5, 2);
    expect(pts[0]).toEqual([0, 0]);
    expect(pts[pts.length - 1]).toEqual([5, 2]);
    expect(new Set(pts.map((p) => p.join(","))).size).toBe(pts.length);
    for (let i = 1; i < pts.length; i++) {
      expect(Math.abs(pts[i][0] - pts[i - 1][0])).toBeLessThanOrEqual(1);
      expect(Math.abs(pts[i][1] - pts[i - 1][1])).toBeLessThanOrEqual(1);
    }
  });

  test("a line drawn backwards covers the same pixels", () => {
    const key = (p: [number, number][]) =>
      p
        .map((q) => q.join(","))
        .sort()
        .join(" ");
    expect(key(linePoints(1, 4, 7, 0))).toBe(key(linePoints(7, 0, 1, 4)));
  });

  test("a square drag takes its longer side, the way it was dragged", () => {
    const from = { x: 5, y: 5 };
    expect(squareTo(from, { x: 8, y: 6 })).toEqual({ x: 8, y: 8 });
    expect(squareTo(from, { x: 4, y: 1 })).toEqual({ x: 1, y: 1 });
    expect(squareTo(from, { x: 5, y: 2 })).toEqual({ x: 8, y: 2 });
  });

  test("a circle is as wide and as high as its box, and round at every size", () => {
    const widths = (size: number) => {
      const rows = new Array<number>(size).fill(0);
      for (const [, y] of ellipsePoints(0, 0, size - 1, size - 1, true)) rows[y]++;
      return rows;
    };
    expect([2, 3, 4, 5].map(widths)).toEqual([
      [2, 2],
      [1, 3, 1],
      [2, 4, 4, 2],
      [3, 5, 5, 5, 3],
    ]);
    expect(widths(9)).toEqual([3, 5, 7, 9, 9, 9, 7, 5, 3]);
  });

  test("a straight line is level, upright or at 45°, whichever is nearest", () => {
    const from = { x: 0, y: 0 };
    expect(straightTo(from, { x: 7, y: 2 })).toEqual({ x: 7, y: 0 });
    expect(straightTo(from, { x: -2, y: 7 })).toEqual({ x: 0, y: 7 });
    expect(straightTo(from, { x: -6, y: 4 })).toEqual({ x: -6, y: 6 });
  });

  test("a brush is a square on each cell, and no cell comes twice", () => {
    expect(brushPoints([[3, 3]], 1)).toEqual([[3, 3]]);
    const even = brushPoints([[3, 3]], 2);
    expect(even).toEqual([[3, 3], [4, 3], [3, 4], [4, 4]]); // prettier-ignore
    const line = brushPoints(linePoints(1, 1, 4, 1), 3);
    expect(line).toHaveLength(6 * 3);
    expect(new Set(line.map(String)).size).toBe(line.length);
    expect(line[0]).toEqual([0, 0]);
  });

  test("a freehand line loses the corners of its diagonal steps, and no other cell", () => {
    const stair: [number, number][] = [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2]]; // prettier-ignore
    expect(withoutCorners(stair)).toEqual([[0, 0], [1, 1], [2, 2]]); // prettier-ignore
    const bend: [number, number][] = [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]]; // prettier-ignore
    expect(withoutCorners(bend)).toEqual([[0, 0], [1, 0], [2, 1], [2, 2]]); // prettier-ignore
    const level = linePoints(0, 0, 4, 0);
    expect(withoutCorners(level)).toEqual(level);
  });

  test("the cells like one are of its colour, connected or not, and empty ones too", () => {
    const frame = ["A.A", ".BA"];
    expect(samePoints(frame, 0, 0)).toEqual([[0, 0], [2, 0], [2, 1]]); // prettier-ignore
    expect(samePoints(frame, 1, 0)).toEqual([[1, 0], [0, 1]]); // prettier-ignore
    expect(samePoints(frame, 3, 0)).toEqual([]);
  });

  test("an unfilled rectangle is its border only", () => {
    const pts = rectPoints(0, 0, 3, 2, false);
    expect(pts.length).toBe(4 * 2 + (3 - 1) * 2 - 2 * 2 + 2); // perimeter of 4x3
    expect(pts.some(([x, y]) => x === 1 && y === 1)).toBe(false);
    expect(rectPoints(0, 0, 3, 2, true).length).toBe(12);
  });

  test("a rectangle is the same whichever corner the drag started from", () => {
    const key = (p: [number, number][]) =>
      p
        .map((q) => q.join(","))
        .sort()
        .join(" ");
    expect(key(rectPoints(3, 2, 0, 0, true))).toBe(key(rectPoints(0, 0, 3, 2, true)));
  });

  test("a square drag gives a circle, and the outline is hollow", () => {
    const filled = ellipsePoints(0, 0, 8, 8, true);
    const ring = ellipsePoints(0, 0, 8, 8, false);
    expect(ring.length).toBeLessThan(filled.length);
    expect(ring.some(([x, y]) => x === 4 && y === 4)).toBe(false);
    expect(filled.some(([x, y]) => x === 4 && y === 4)).toBe(true);
    // Round, not square: the corners of the drag box are outside the disc.
    expect(filled.some(([x, y]) => x === 0 && y === 0)).toBe(false);
  });
});

describe("flood fill", () => {
  const frame = ["AA..", "A.B.", "..BB", "AAAA"];

  test("it takes the connected run and stops at a different colour", () => {
    const pts = floodPoints(frame, 0, 0);
    expect(pts).toContainEqual([0, 0]);
    expect(pts).toContainEqual([1, 0]);
    expect(pts).toContainEqual([0, 1]);
    expect(pts).not.toContainEqual([2, 2]); // B
    expect(pts).not.toContainEqual([0, 3]); // same colour, not connected
  });

  test("it is 4-connected: it does not leak through a diagonal", () => {
    // The `.` at (1,1) reaches (1,2) and (0,2) straight down and left. The `.`
    // at (2,0) is the same colour and touches the region only at a corner —
    // an 8-connected fill would take it, a 4-connected one must not.
    const pts = floodPoints(frame, 1, 1);
    expect(pts).toContainEqual([0, 2]);
    expect(pts).not.toContainEqual([2, 0]);
    expect(pts).not.toContainEqual([2, 2]); // B, a different colour
  });

  test("a seed outside the frame fills nothing", () => {
    expect(floodPoints(frame, -1, 0)).toEqual([]);
    expect(floodPoints(frame, 0, 99)).toEqual([]);
  });
});

describe("shape select", () => {
  // Two shapes: an A/B blob top-left and a lone A bottom-right. The colours are
  // deliberately shared across shapes, so a colour-based flood would join them.
  const frame = ["AB..", "BB..", "....", "...A"];

  test("it takes every connected pixel, whatever colour it is", () => {
    const pts = shapePoints(frame, 0, 0);
    expect(pts).toHaveLength(4);
    expect(pts).toContainEqual([1, 0]); // B, a different colour, same shape
    expect(pts).not.toContainEqual([3, 3]); // same colour, a different shape
  });

  test("empty space is not a shape: a transparent seed selects nothing", () => {
    expect(shapePoints(frame, 3, 0)).toEqual([]);
    expect(shapePoints(frame, 0, 2)).toEqual([]);
  });

  test("a seed outside the frame selects nothing", () => {
    expect(shapePoints(frame, -1, 0)).toEqual([]);
    expect(shapePoints(frame, 0, 99)).toEqual([]);
  });
});

describe("select by colour", () => {
  test("every cell of the character, connected or not, and nothing for empty", () => {
    const frame = ["AB.A", "..BA", "A..."];
    expect(charPoints(frame, "A")).toEqual([
      [0, 0],
      [3, 0],
      [3, 1],
      [0, 2],
    ]);
    expect(charPoints(frame, ".")).toEqual([]);
    expect(charPoints(frame, "Z")).toEqual([]);
  });
});
