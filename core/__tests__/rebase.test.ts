import { describe, expect, test } from "vitest";

import {
  liftPart,
  type Part,
  rebase,
  type RebaseOptions,
  recutSlices,
  type SpriteFile,
  validateSprite,
} from "../src/index.ts";

const PALETTE = { A: "#ff0000", B: "#0000ff", K: "#000000" };
const art = (rows: string[], more: Partial<SpriteFile> = {}): SpriteFile => ({
  ...{ name: "ship", w: rows[0].length, h: rows.length, palette: PALETTE, frames: [rows] },
  ...more,
});

const done = (base: SpriteFile, hand: SpriteFile, made: SpriteFile, options?: RebaseOptions) => {
  const r = rebase(base, hand, made, options);
  if ("why" in r) throw new Error(r.why);
  expect(validateSprite(r.sprite)).toEqual([]);
  return r;
};

describe("art made anew, with the hand's edits on it", () => {
  test("has what either changed, and says where both did", () => {
    const base = art(["AAAA", "AAAA"]);
    const hand = art(["KAAA", "AAKA"]);
    const made = art(["AAAB", "AABA"]);
    const { sprite, nodes } = done(base, hand, made);
    expect(sprite.frames[0]).toEqual(["KAAB", "AAKA"]);
    const clash = { slice: 0, frame: 0, variant: null, x: 2, y: 1, hand: "K", generated: "B" };
    expect(nodes).toMatchObject([{ path: [], kept: 1, off: 0, clashes: [clash] }]);
    const theirs = done(base, hand, made, { prefer: "generated" });
    expect(theirs.sprite.frames[0]).toEqual(["KAAB", "AABA"]);
  });

  test("is one side's where the other changed nothing", () => {
    const base = art(["AA"]);
    const grown = art(["AAA", "KKK"]);
    expect(done(base, grown, base).sprite).toEqual(grown);
    expect(done(base, base, grown).sprite).toEqual(grown);
    expect(done(base, base, grown).nodes).toEqual([]);
  });

  test("takes the edits to where the art went on a larger grid", () => {
    const base = art(["ABA", "AAA"]);
    const hand = art(["ABA", "KAA"]);
    const made = art([".....", "..ABA", "..AAA"]);
    const { sprite, nodes } = done(base, hand, made);
    expect(sprite.frames[0]).toEqual([".....", "..ABA", "..KAA"]);
    expect(nodes[0].moved).toMatchObject({ dx: 2, dy: 1 });
    const told = done(base, hand, made, { at: { dx: 0, dy: 0 } });
    expect(told.sprite.frames[0]).toEqual([".....", "K.ABA", "..AAA"]);
  });

  test("looks for where it went on a grid of the same size only when told how far", () => {
    const base = art(["BAB..", "AAA.."]);
    const hand = art(["BKB..", "AAA.."]);
    const made = art(["..BAB", "..AAA"]);
    expect(done(base, hand, made, { search: 2 }).sprite.frames[0]).toEqual(["..BKB", "..AAA"]);
    expect(done(base, hand, made).nodes[0].clashes).toHaveLength(1);
  });

  test("cannot be when the hand's cells are not the ones there were", () => {
    const base = art(["AA"]);
    const framed = { ...base, frames: [["AA"], ["AK"]] };
    expect(rebase(base, framed, art(["AB"]))).toEqual({
      why: "the sprite had its number of frames changed from 1 to 2",
    });
    expect(rebase(base, art(["AAA"]), art(["AB"]))).toEqual({
      why: "the sprite had its size changed from 2×1 to 3×1",
    });
  });

  test("merges colours, and moves the hand's off a character that is another now", () => {
    const base = art(["AA"]);
    const hand = art(["AC"], { palette: { ...PALETTE, B: "#0000aa", C: "#00ff00" } });
    const made = art(["BA"], { palette: { A: "#ee0000", B: PALETTE.B, C: "#ffffff" } });
    const { sprite, nodes } = done(base, hand, made);
    expect(nodes[0].renamed).toEqual([{ from: "C", to: "D" }]);
    expect(sprite.frames[0]).toEqual(["BD"]);
    expect(sprite.palette).toEqual({ A: "#ee0000", B: "#0000aa", C: "#ffffff", D: "#00ff00" });
  });

  test("keeps a colour that one dropped and the other draws with", () => {
    const base = art(["AB"], { variants: { night: { A: "#110000", B: "#000011" } } });
    const { B: _, ...left } = PALETTE;
    const dropped = art(["A."], { palette: left, variants: { night: { A: "#110000" } } });
    const { sprite } = done(base, dropped, art(["AB", "BB"], { variants: base.variants }));
    expect(sprite.frames[0]).toEqual(["A.", "BB"]);
    expect(sprite.palette.B).toBe(PALETTE.B);
    expect(sprite.variants).toEqual(base.variants);
  });

  test("says which colours, materials and animations both changed", () => {
    const more = (A: string, run: number[]) => ({
      ...art(["A"], { palette: { ...PALETTE, A }, animations: { fly: run } }),
      frames: [["A"], ["B"]],
    });
    const { sprite, nodes } = done(
      more("#110000", [0]),
      more("#220000", [1]),
      more("#330000", [0, 1]),
    );
    expect(nodes[0].values).toEqual([
      { what: "colour A", hand: "#220000", generated: "#330000" },
      { what: "animation fly", hand: "[1]", generated: "[0,1]" },
    ]);
    expect(sprite.animations).toEqual({ fly: [1] });
  });

  describe("with parts", () => {
    const lamp = (rows: string[], more: Partial<Part> = {}) =>
      ({ ...art(rows), ...{ name: "lamp", x: 1, y: 0 }, ...more }) as Part;
    const ship = (rows: string[], ...parts: Part[]) => art(rows, { parts });
    const partsOf = (s: SpriteFile) => s.parts!.map(({ name, x, y }) => `${name} ${x},${y}`);

    test("settles each by its name, its place apart from its drawing", () => {
      const base = ship(["AAA"], lamp(["AA"]));
      const hand = ship(["AAA"], lamp(["KA"]));
      const made = ship(["AAA"], lamp(["AB"], { x: 2, behind: true }));
      const { sprite, nodes } = done(base, hand, made);
      expect(sprite.parts).toMatchObject([{ x: 2, behind: true, frames: [["KB"]] }]);
      expect(nodes).toMatchObject([{ path: ["lamp"], kept: 1 }]);
    });

    test("moves the hand's with the art on a larger grid", () => {
      const base = ship(["BAB"], lamp(["A"]));
      const wheel: Part = { name: "wheel", x: 0, y: 0, use: "wheel" };
      const hand = ship(["BAB"], lamp(["A"], { x: 2 }), wheel);
      const made = ship(["..BAB"], lamp(["A"], { x: 3 }));
      const { sprite, nodes } = done(base, hand, made);
      expect(partsOf(sprite)).toEqual(["lamp 4,0", "wheel 2,0"]);
      expect(nodes).toEqual([]);
    });

    test("keeps what the hand cut out, and one that is gone from the new art if the hand drew on it", () => {
      const base = ship(["BAB"], lamp(["A"]));
      const cut = liftPart(base, "nose", [[0, 0]], { cut: true })!.node;
      const lifted = done(base, cut, ship(["BAA"], lamp(["A"]))).sprite;
      expect([lifted.frames[0], partsOf(lifted)]).toEqual([[".AA"], ["lamp 1,0", "nose 0,0"]]);
      const drawn = ship(["BAB"], lamp(["K"]));
      const gone = done(base, drawn, art(["BAB"]));
      expect(partsOf(gone.sprite)).toEqual(["lamp 1,0"]);
      expect(gone.nodes[0].values).toEqual([
        { what: "part lamp", hand: "changed", generated: "removed" },
      ]);
      expect(done(base, base, art(["BAB"])).sprite.parts).toBeUndefined();
      expect(done(base, art(["BAB"]), base).sprite.parts).toBeUndefined();
    });

    test("has them in the order the hand gave them", () => {
      const [a, b, c] = ["a", "b", "c"].map((name) => lamp(["A"], { name }));
      const { sprite } = done(ship(["A"], a, b), ship(["A"], b, a), ship(["A"], a, c, b));
      expect(sprite.parts!.map((p) => p.name)).toEqual(["b", "a", "c"]);
    });
  });

  describe("in depth", () => {
    const deep = (...grids: string[][]) =>
      art(grids[0], { slices: grids.slice(1).map((rows) => ({ frames: [rows] })) });
    const gridsOf = (s: SpriteFile) => [s, ...s.slices!].map((g) => g.frames[0]);

    test("has the edits of each slice on it, and a slice's name", () => {
      const base = deep(["AA"], ["AA"], ["AA"]);
      const hand = deep(["AA"], ["KA"], ["AA"]);
      hand.slices![1].name = "tread";
      const { sprite, nodes } = done(base, hand, deep(["AB"], ["AB"], ["AB"]));
      expect(gridsOf(sprite)).toEqual([["AB"], ["KB"], ["AB"]]);
      expect(sprite.slices![1].name).toBe("tread");
      expect(nodes).toMatchObject([{ path: [], kept: 1 }]);
    });

    test("finds the slice an edit was on in a deeper one", () => {
      const base = deep(["ABA"], ["AAA"], ["BAB"]);
      const hand = deep(["ABK"], ["AAA"], ["KAB"]);
      const made = deep(["ABA"], ["AAA"], ["AAA"], ["BAB"]);
      expect(gridsOf(done(base, hand, made).sprite)).toEqual([["ABK"], ["AAA"], ["AAA"], ["KAB"]]);
    });

    test("is cut the way the hand cut it", () => {
      const base = deep(["AA", "BB"], ["AA", "BB"]);
      const hand = recutSlices(deep(["KA", "BB"], ["AA", "BB"]), "down");
      const { sprite } = done(base, hand, deep(["AB", "BB"], ["AA", "BB"]));
      expect(recutSlices(sprite, "back")).toMatchObject(deep(["KB", "BB"], ["AA", "BB"]));
      expect(sprite.stack).toBe("down");
      expect(rebase(base, hand, art(["AA"]))).toEqual({
        why: "its slices go another way now, and it has no slices",
      });
    });
  });

  test("has the decals of both, only where something is drawn", () => {
    const rusted = (rows: string[], decals?: string[]) =>
      art(rows, {
        variants: { rust: { r: "#aa5500" } },
        ...(decals && { decals: { rust: [decals] } }),
      });
    const base = rusted(["AAA"]);
    const hand = rusted(["AAA"], ["rr."]);
    const made = rusted([".AA"], ["..r"]);
    const { sprite } = done(base, hand, made);
    expect(sprite.decals).toEqual({ rust: [[".rr"]] });
  });

  test("settles a level as a grid of its own", () => {
    const far = (rows: string[]) => ({ levels: [{ ...art(rows), name: "far" }] });
    const [base, hand, made] = ["AA", "KA", "AB"].map((row) => art(["A"], far([row])));
    const { sprite, nodes } = done(base, hand, made);
    expect(sprite.levels![0].frames[0]).toEqual(["KB"]);
    expect(nodes[0].path).toEqual(["@far"]);
  });
});
