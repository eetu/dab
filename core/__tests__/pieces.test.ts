import { describe, expect, test } from "vitest";

import { pieceIn, type PieceSpec } from "../src/index.ts";

/** What of `frames` a piece takes, the rest left out. */
const taken = (frames: string[][], spec: PieceSpec) => {
  const { cells, lost } = pieceIn(frames, spec);
  const rows = frames.map((f, i) => {
    const own = new Set(cells[i].map((c) => c.join()));
    return f.map((row, y) => [...row].map((ch, x) => (own.has(`${x},${y}`) ? ch : ".")).join(""));
  });
  return { rows, lost };
};

describe("a piece of a drawing", () => {
  test("is what touches the seed in its characters, corners counted", () => {
    const frame = ["A.A", "BA.", "..A"];
    expect(taken([frame], { chars: "A", seeds: [{ x: 0, y: 0 }] }).rows).toEqual([
      ["A.A", ".A.", "..A"],
    ]);
    const apart = ["AA.A", "AA.A"];
    expect(taken([apart], { seeds: [{ x: 3, y: 1 }] }).rows).toEqual([["...A", "...A"]]);
  });

  test("is followed from frame to frame by what it overlaps most", () => {
    const frames = [["AA...A"], [".AA..A"], ["..AA.A"], [".A.AAA"]];
    const { rows, lost } = taken(frames, { seeds: [{ x: 2, y: 0, frame: 1 }] });
    expect(rows).toEqual([["AA...."], [".AA..."], ["..AA.."], ["...AAA"]]);
    expect(lost).toEqual([]);
  });

  test("is said to be lost where nothing overlaps it, and found again after", () => {
    const frames = [["AA..."], ["...AA"], ["AA..."]];
    const one = taken(frames, { seeds: [{ x: 0, y: 0 }] });
    expect(one.rows).toEqual([["AA..."], ["....."], ["AA..."]]);
    expect(one.lost).toEqual([1]);
    const both = taken(frames, {
      seeds: [
        { x: 0, y: 0 },
        { x: 3, y: 0, frame: 1 },
      ],
    });
    expect(both.rows[1]).toEqual(["...AA"]);
    expect(both.lost).toEqual([2]);
  });

  test("of several seeds on a frame has what touches any of them", () => {
    const seeds = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
    ];
    expect(taken([["AA.BB"], [".A..B"]], { seeds }).rows).toEqual([["AA.BB"], [".A..B"]]);
  });

  test("stays in its box, and takes what is attached to it", () => {
    const frame = ["AAAA", "B..A", "BB.B"];
    const box = { x: 0, y: 0, w: 2, h: 3 };
    expect(taken([frame], { box, chars: "A" }).rows).toEqual([["AA..", "....", "...."]]);
    expect(taken([frame], { box, chars: "A", attach: "B" }).rows).toEqual([
      ["AA..", "B...", "BB.."],
    ]);
    expect(taken([frame], { chars: "A", attach: "B", seeds: [{ x: 0, y: 0 }] }).rows).toEqual([
      ["AAAA", "B..A", "BB.B"],
    ]);
  });
});
