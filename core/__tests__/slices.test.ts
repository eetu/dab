// Slices: the sprite in depth, a node by path, kept in step with the frames, coloured by the
// sprite's palette, and written one row a line as the front is.
import { describe, expect, test } from "vitest";

import {
  addFrame,
  addSlice,
  cutOf,
  depthOf,
  fromJson,
  moveSlice,
  nodeAt,
  recutSlices,
  removeColour,
  removeFrame,
  removeSlice,
  renameChar,
  renameSlice,
  resizeSprite,
  seenThrough,
  setColour,
  setPixels,
  slicePath,
  spotIn,
  type SpriteFile,
  stackSlices,
  toJson,
  uncuttable,
  unusedChars,
  validateSprite,
  voxelsOf,
  WAYS,
  withNode,
} from "../src/index.ts";

/** A 3x2 box: blue in front, a green ring behind, red at the back, the ring named. */
const box = (): SpriteFile => ({
  name: "box",
  w: 3,
  h: 2,
  palette: { R: "#ff0000", G: "#00ff00", B: "#0000ff", Y: "#ffff00" },
  frames: [["BBB", "BBB"]],
  slices: [{ name: "ring", frames: [["G.G", "GGG"]] }, { frames: [["RRR", "RRR"]] }],
});

describe("slices", () => {
  test("a slice is a node: drawn on through its path, the sprite's size and colours its own", () => {
    const s = box();
    expect(depthOf(s)).toBe(3);
    const node = nodeAt(s, slicePath(1));
    expect(node?.frames).toEqual([["G.G", "GGG"]]);
    expect(node?.palette).toBe(s.palette);
    expect(node?.w).toBe(3);
    const drawn = withNode(s, slicePath(1), (n) => ({
      ...n,
      frames: [setPixels(n.frames[0], [[1, 0]], "Y")],
    }));
    expect(drawn.slices?.[0].frames).toEqual([["GYG", "GGG"]]);
    expect(drawn.frames).toEqual(s.frames);
    expect(validateSprite(drawn)).toEqual([]);
    expect(nodeAt(s, slicePath(3))).toBeNull();
  });

  test("a colour changed while a slice is in hand is the sprite's, and colours every slice", () => {
    const s = withNode(box(), slicePath(2), (n) => setColour(n, "R", "#800000"));
    expect(s.palette.R).toBe("#800000");
    expect(s.slices?.[1].frames).toEqual([["RRR", "RRR"]]);
  });

  test("frames come and go in every slice at once", () => {
    const two = addFrame(box());
    expect(two.slices?.map((l) => l.frames.length)).toEqual([2, 2]);
    expect(validateSprite(two)).toEqual([]);
    const one = removeFrame(two, 0);
    expect(one.slices?.map((l) => l.frames.length)).toEqual([1, 1]);
  });

  test("a colour dropped or renamed is dropped or renamed behind the front too", () => {
    const dropped = removeColour(box(), "R");
    expect(dropped.slices?.[1].frames).toEqual([["...", "..."]]);
    expect(validateSprite(dropped)).toEqual([]);
    const renamed = renameChar(box(), "G", "g");
    expect(renamed.slices?.[0].frames).toEqual([["g.g", "ggg"]]);
    expect(validateSprite(renamed)).toEqual([]);
    // A colour only a slice uses is in use.
    expect(unusedChars(box())).toEqual(["Y"]);
  });

  test("the slices grow and shrink with the grid", () => {
    const big = resizeSprite(box(), 4, 3);
    expect(big.slices?.[1].frames).toEqual([["RRR.", "RRR.", "...."]]);
    expect(validateSprite(big)).toEqual([]);
  });

  test("a new slice is a copy of the one in front of it; the last one gone, the key goes", () => {
    const s = addSlice(box(), 0);
    expect(s.slices?.map((l) => l.frames[0][0])).toEqual(["BBB", "G.G", "RRR"]);
    const back = addSlice(box());
    expect(back.slices?.[2].frames).toEqual([["RRR", "RRR"]]);
    expect(removeSlice(box(), 1).slices?.map((l) => l.frames[0][0])).toEqual(["RRR"]);
    const flat = removeSlice(removeSlice(box(), 1), 1);
    expect(flat.slices).toBeUndefined();
    expect(depthOf(flat)).toBe(1);
  });

  /** The first row of every slice, the front first. */
  const rows = (s: SpriteFile) => [s, ...(s.slices ?? [])].map((l) => l.frames[0][0]);
  const names = (s: SpriteFile) => [s.front, ...(s.slices ?? []).map((l) => l.name)];

  test("a slice is put before the front or after any, empty if asked", () => {
    expect(rows(addSlice(box(), -1, true))).toEqual(["...", "BBB", "G.G", "RRR"]);
    expect(rows(addSlice(box(), 1, true))).toEqual(["BBB", "G.G", "...", "RRR"]);
    expect(rows(addSlice(box(), 99, true))).toEqual(["BBB", "G.G", "RRR", "..."]);
  });

  test("the front is taken out as any other slice, and the only one stays", () => {
    const s = removeSlice({ ...box(), front: "face" }, 0);
    expect([rows(s), names(s)]).toEqual([
      ["G.G", "RRR"],
      ["ring", undefined],
    ]);
    expect(validateSprite(s)).toEqual([]);
    const last = removeSlice(removeSlice(s, 0), 0);
    expect([rows(last), last.slices]).toEqual([["RRR"], undefined]);
  });

  test("a slice moves with its name, its decals and the parts on it", () => {
    const part = (name: string, z?: number) => ({ name, x: 0, y: 0, ...(z && { z }), use: "bolt" });
    const s: SpriteFile = {
      ...box(),
      variants: { rusted: {} },
      decals: { rusted: [["Y..", "..."]] },
      parts: [part("on"), part("ring", 1), part("back", 2), part("out", -1), part("past", 3)],
    };
    const moved = moveSlice(s, 0, 2);
    expect([rows(moved), names(moved)]).toEqual([
      ["G.G", "RRR", "BBB"],
      ["ring", undefined, undefined],
    ]);
    expect(moved.decals).toBeUndefined();
    expect(moved.slices?.[1].decals).toEqual(s.decals);
    expect(moved.parts?.map((p) => p.z ?? 0)).toEqual([2, 0, 1, -1, 3]);
    expect(validateSprite(moved)).toEqual([]);
    expect(moveSlice(moved, 2, 0)).toEqual(s);
    for (const [from, to] of [
      [1, 1],
      [0, 3],
      [-1, 0],
    ])
      expect(moveSlice(s, from, to)).toBe(s);
  });

  test("the front has a name too, written before the slices", () => {
    const s = renameSlice(box(), 0, "face");
    expect(names(s)).toEqual(["face", "ring", undefined]);
    const text = toJson(s);
    expect(text.indexOf('"front": "face"')).toBeLessThan(text.indexOf('"slices"'));
    const back = fromJson(text);
    expect("sprite" in back && back.sprite).toEqual(s);
    expect(names(renameSlice(s, 0, ""))[0]).toBeUndefined();
    expect(names(recutSlices(s, "down"))).toEqual([undefined, undefined]);
  });

  test("a name is a label: drawing, frames, colours and size all keep it", () => {
    const s = box();
    const kept = [
      withNode(s, slicePath(1), (n) => ({ ...n, frames: [setPixels(n.frames[0], [[1, 0]], "Y")] })),
      addFrame(s),
      renameChar(s, "G", "g"),
      resizeSprite(s, 4, 3),
    ];
    for (const t of kept) expect(t.slices?.[0].name).toBe("ring");
    const named = renameSlice(s, 2, " back ");
    expect(named.slices?.[1]).toEqual({ name: "back", frames: [["RRR", "RRR"]] });
    expect(validateSprite(named)).toEqual([]);
    expect(renameSlice(s, 1, "").slices?.[0]).toEqual({ frames: [["G.G", "GGG"]] });
    expect(renameSlice(s, 1, "ring")).toBe(s);
    expect(renameSlice(s, 3, "x")).toBe(s);
    expect(validateSprite({ ...s, slices: [{ name: " ", frames: s.frames }] })).not.toEqual([]);
  });

  test("turned to stack down and back, written as it is", () => {
    const down = stackSlices(box(), "down");
    expect(down.stack).toBe("down");
    expect(stackSlices(down, "down")).toBe(down);
    expect(stackSlices(down, "back").stack).toBeUndefined();
    const text = toJson(down);
    expect(text.indexOf('"stack": "down"')).toBeLessThan(text.indexOf('"slices"'));
    const back = fromJson(text);
    expect("sprite" in back && back.sprite.stack).toBe("down");
  });

  test("cut another way it is the same voxels, and cut again as it was", () => {
    const s = addFrame(box());
    s.slices![0].frames[1] = ["YGY", "G.G"];
    const unnamed = { ...s, slices: s.slices?.map(({ frames }) => ({ frames })) };
    const top = recutSlices(s, "down");
    const side = recutSlices(s, "left");
    expect([top.w, top.h, top.stack, depthOf(top)]).toEqual([3, 3, "down", 2]);
    expect([side.w, side.h, side.stack, depthOf(side)]).toEqual([3, 2, "left", 3]);
    // The top floor: the back's first row, the ring's, the front's.
    expect(top.frames[0]).toEqual(["RRR", "G.G", "BBB"]);
    // The right side: the front's last column, the ring's, the back's.
    expect(side.frames[0]).toEqual(["BGR", "BGR"]);
    for (const cut of [top, side]) {
      expect(validateSprite(cut)).toEqual([]);
      for (const frame of [0, 1]) expect(voxelsOf(cut, { frame })).toEqual(voxelsOf(s, { frame }));
      for (const way of WAYS) expect(recutSlices(recutSlices(cut, way), "back")).toEqual(unnamed);
    }
    expect(recutSlices(top, "left")).toEqual(side);
    expect(recutSlices(s, "back")).toBe(s);
  });

  test("a sprite one voxel high is one grid from the top, and can be cut back", () => {
    const flat = { ...box(), h: 1, frames: [["BBB"]], slices: [{ frames: [["RRR"]] }] };
    const top = recutSlices(flat, "down");
    expect([top.frames[0], top.slices]).toEqual([["RRR", "BBB"], undefined]);
    expect(recutSlices(top, "back")).toEqual(flat);
  });

  test("what has no slices, or has levels, is not cut another way", () => {
    const s = box();
    const level = { name: "far", w: 1, h: 1, palette: { R: "#ff0000" }, frames: [["R"]] };
    for (const t of [
      { ...s, slices: undefined },
      { ...s, levels: [level] },
    ]) {
      expect(uncuttable(t)).not.toBeNull();
      expect(recutSlices(t, "down")).toBe(t);
    }
    expect(uncuttable(s)).toBeNull();
  });

  test("written one row a line, right after the front's frames, and read back as it was", () => {
    const text = toJson(box());
    expect(text).toContain('"slices": [');
    expect(text.indexOf('"slices"')).toBeGreaterThan(text.indexOf('"frames"'));
    expect(text).toMatch(/\n\s+"G\.G",\n\s+"GGG"\n/);
    expect(text).toMatch(/\{\n\s+"name": "ring",\n\s+"frames": \[/);
    const back = fromJson(text);
    expect("sprite" in back && back.sprite.slices).toEqual(box().slices);
  });
});

test("a voxel is found again once the thing is cut another way", () => {
  const [w, h, deep] = [5, 3, 4];
  const blank = () => Array.from({ length: h }, () => ".".repeat(w));
  const at = { slice: 1, x: 3, y: 2 };
  const all = Array.from({ length: deep }, blank);
  all[at.slice][at.y] = "...A.";
  for (const from of ["back", "down", "left"] as const) {
    const s: SpriteFile = {
      ...{ name: "one", w, h, palette: { A: "#ff0000" }, frames: [all[0]] },
      ...{ slices: all.slice(1).map((rows) => ({ frames: [rows] })), stack: from },
    };
    for (const to of ["back", "down", "left"] as const) {
      const cut = recutSlices(s, to);
      const p = spotIn(from, to, cutOf(from, w, h, deep), at);
      const rows = p.slice ? cut.slices?.[p.slice - 1].frames[0] : cut.frames[0];
      expect(rows?.[p.y]?.[p.x], `${from} to ${to}`).toBe("A");
    }
  }
});

test("looked through, the first slice with anything there shows", () => {
  expect(
    seenThrough([
      ["A..", "..."],
      ["BB.", "..."],
      ["CCC", "..C"],
    ]),
  ).toEqual(["ABC", "..C"]);
  expect(seenThrough([])).toEqual([]);
});
