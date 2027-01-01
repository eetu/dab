// Decals: cells one variant alone has, laid on the drawing when it is shown in that variant. What
// every operation is held to is that it comes to the same whether the decals are drawn in before
// it or after.
import { describe, expect, test } from "vitest";

import {
  addFrame,
  addSlice,
  assembly,
  clearDecals,
  copyVariant,
  cyclesOf,
  decalCount,
  decalsOf,
  dropVariantColour,
  duplicateFrame,
  flattenSprite,
  flipBody,
  fromJson,
  insertFrames,
  inVariant,
  liftPart,
  moveFrame,
  nextFreeChar,
  nodeAt,
  ownChars,
  pixels,
  recutSlices,
  removeColour,
  removeFrame,
  removeVariant,
  renameChar,
  renameSlice,
  renameVariant,
  resizeSprite,
  rowsIn,
  setMaterial,
  setPixels,
  slicePath,
  type SpriteBody,
  type SpriteFile,
  toJson,
  unusedChars,
  validateSprite,
  voxelsOf,
  withDecals,
  withNode,
} from "../src/index.ts";

/** A hull two slices deep and two frames long, with rust on it that only `rusted` has. */
const hull = (): SpriteFile => ({
  name: "hull",
  w: 3,
  h: 2,
  palette: { A: "#ff0000", B: "#880000" },
  variants: { green: { A: "#00ff00" }, rusted: { A: "#777777", r: "#aa5500" } },
  animations: { roll: [0, 1] },
  frames: [
    ["AAB", ".AA"],
    ["BAA", "AA."],
  ],
  decals: { rusted: [[".r.", "..B"], []] },
  slices: [
    {
      name: "back",
      frames: [
        ["BBB", "BBB"],
        ["ABA", "BBB"],
      ],
      decals: { rusted: [[], ["r..", "..."]] },
    },
  ],
});

const worn = (s: SpriteFile) => inVariant(s, "rusted");
/** What `s` has on every slice in every frame, as it is in `rusted`. */
const seen = (s: SpriteBody) => [s, ...(s.slices ?? [])].map((g) => g.frames);

describe("decals", () => {
  test("show in their variant alone, and only where something is drawn", () => {
    const s = hull();
    expect(validateSprite(s)).toEqual([]);
    expect(rowsIn(s, 0)).toBe(s.frames[0]);
    expect(rowsIn(s, 0, "green")).toBe(s.frames[0]);
    expect(rowsIn(s, 0, "rusted")).toEqual(["ArB", ".AB"]);
    expect(rowsIn(s, 1, "rusted")).toBe(s.frames[1]);
    const stray = { ...s, decals: { rusted: [["...", "r.."], []] } };
    expect(rowsIn(stray, 0, "rusted")).toEqual(s.frames[0]);
  });

  test("a sprite in one variant alone is drawn in its colours, and knows no others", () => {
    const s = worn(hull());
    expect(s.palette).toEqual({ A: "#777777", B: "#880000", r: "#aa5500" });
    expect(s.variants).toBeUndefined();
    expect(s.slices?.[0]).toEqual({
      name: "back",
      frames: [
        ["BBB", "BBB"],
        ["rBA", "BBB"],
      ],
    });
    expect(validateSprite(s)).toEqual([]);
  });

  test("rubbed out, they are gone from wherever they were", () => {
    for (const path of [[], slicePath(1)]) {
      const s = withNode(hull(), path, (n) => clearDecals(n, "rusted"));
      expect(nodeAt(s, path)?.decals).toBeUndefined();
      expect(JSON.parse(toJson(s)).variants).toEqual(hull().variants);
    }
    const s = withNode(hull(), [], (n) => removeVariant(n, "rusted"));
    expect(toJson(s)).not.toContain("decals");
  });

  test("every reader draws them", () => {
    const s = hull();
    const at = { variant: "rusted" };
    expect(pixels(s, 0, at)).toEqual(pixels(worn(s), 0));
    expect(assembly(s, 0, at)).toEqual(assembly(worn(s)));
    expect(voxelsOf(s, { ...at, frame: 1 })).toEqual(voxelsOf(worn(s), { frame: 1 }));
    const flat = flattenSprite(s, at);
    expect(pixels({ ...s, ...flat, variants: undefined, decals: undefined })).toEqual(
      pixels(worn(s)),
    );
  });

  test("leave the shape alone: the same voxels are there in every variant", () => {
    const shape = (variant: string | null) =>
      Array.from(voxelsOf(hull(), { variant }).px, (c) => c !== 0);
    expect(shape("rusted")).toEqual(shape(null));
  });

  test("drawn on as a sprite of their own, and put back where there is something to lie on", () => {
    const s = hull();
    const on = decalsOf(s, "rusted");
    expect(on.frames[0]).toEqual([".r.", "..B"]);
    expect(on.frames[1]).toEqual(["...", "..."]);
    expect(on.palette.r).toBe("#aa5500");
    const more = withDecals(s, "rusted", {
      ...on,
      frames: [
        setPixels(
          on.frames[0],
          [
            [0, 0],
            [0, 1],
          ],
          "r",
        ),
        on.frames[1],
      ],
    });
    expect(more.decals?.rusted).toEqual([["rr.", "..B"], []]);
    expect(more.frames).toEqual(s.frames);
    expect(more.slices).toEqual(s.slices);
    expect(withDecals(s, "rusted", decalsOf(s, "rusted"))).toEqual(s);
    // The first on a variant makes it, and the last rubbed out leaves nothing in the file.
    const first = withDecals(hull(), "painted", { ...on, slices: undefined });
    expect(first.variants?.painted).toEqual({});
    expect(first.decals?.painted).toEqual([[".r.", "..B"], []]);
    expect(clearDecals(s, "rusted").decals).toBeUndefined();
    expect(clearDecals(s, "rusted").slices?.[0].decals).toBeUndefined();
  });

  test("are written after the frames they lie on, and read back the same", () => {
    const s = hull();
    const json = toJson(s);
    expect(fromJson(json)).toEqual({ sprite: s });
    expect(json).toContain(
      '  "decals": {\n    "rusted": [\n      [\n        ".r.",\n        "..B"\n      ],\n      []\n    ]\n  }',
    );
  });

  test.each<[string, (s: SpriteFile) => SpriteFile]>([
    ["a frame added", (s) => addFrame(s, 0)],
    ["a frame doubled", (s) => duplicateFrame(s, 0)],
    ["a frame dropped", (s) => removeFrame(s, 0)],
    ["a frame moved", (s) => moveFrame(s, 1, 0)],
    ["frames put in", (s) => insertFrames(s, 0, [["AAA", "AAA"]])],
    ["a crop", (s) => resizeSprite(s, 2, 1)],
    ["room around it", (s) => resizeSprite(s, 5, 4, "center")],
    ["turned over", (s) => flipBody(s, "h")],
    ["one frame turned over", (s) => flipBody(s, "v", [0])],
    ["cut down", (s) => recutSlices(s, "down")],
    ["cut to the side", (s) => recutSlices(s, "left")],
    ["a colour's character changed", (s) => renameChar(s, "B", "z")],
    ["an own colour's character changed", (s) => renameChar(s, "r", "z")],
    ["a slice named", (s) => renameSlice(s, 1, "rear")],
    ["a slice drawn on", (s) => withNode(s, slicePath(1), (n) => flipBody(n, "h"))],
  ])("keep to what they are on: %s", (_, op) => {
    const s = op(hull());
    expect(validateSprite(s)).toEqual([]);
    expect(seen(worn(s))).toEqual(seen(op(worn(hull()))));
  });

  test("a slice's copy has none, and a part cut out takes those on it along", () => {
    const s = hull();
    expect(addSlice(s, 1).slices?.[1]).toEqual({ frames: s.slices?.[0].frames });
    const cut = liftPart(
      s,
      "top",
      [
        [1, 0],
        [2, 0],
      ],
      { cut: true },
    )!;
    const part = nodeAt(cut.node as SpriteFile, ["top"]);
    expect(part?.decals).toEqual({ rusted: [["r."], []] });
    expect(cut.node.decals).toEqual({ rusted: [["...", "..B"], []] });
  });

  test("a variant takes its decals along: renamed, copied, dropped", () => {
    const s = hull();
    const old = renameVariant(s, "rusted", "old");
    expect(Object.keys(old.variants ?? {})).toEqual(["green", "old"]);
    expect(old.decals?.old).toEqual(s.decals?.rusted);
    expect(old.slices?.[0].decals).toEqual({ old: s.slices?.[0].decals?.rusted });
    expect(renameVariant(s, "rusted", "green")).toBe(s);
    const two = copyVariant(s, "rusted", "older");
    expect(decalCount(two, "older")).toBe(3);
    expect(decalCount(two, "green")).toBe(0);
    const none = removeVariant(s, "rusted");
    expect(none.variants).toEqual({ green: { A: "#00ff00" } });
    expect(JSON.stringify(none)).not.toContain("rusted");
  });

  test("a colour dropped goes from the decals too", () => {
    const s = removeColour(hull(), "B");
    expect(s.decals).toEqual({ rusted: [[".r.", "..."], []] });
    expect(validateSprite(s)).toEqual([]);
  });

  test("a colour of a variant's own goes with the decals drawn in it", () => {
    const s = hull();
    expect(ownChars(s, "rusted")).toEqual(["r"]);
    const less = dropVariantColour(s, "rusted", "r");
    expect(less.decals).toEqual({ rusted: [["...", "..B"], []] });
    expect(less.slices?.[0].decals).toBeUndefined();
    expect(validateSprite(less)).toEqual([]);
    // One the palette has too shows as the palette's again.
    expect(dropVariantColour(s, "rusted", "A").decals).toEqual(s.decals);
  });

  test("its colours are colours: no other takes their character, and they have a material", () => {
    const s = { ...hull(), variants: { x: { a: "#000000", b: "#000000" } } };
    expect(nextFreeChar({ ...s, palette: {} })).not.toBe("a");
    expect(renameChar(hull(), "A", "r")).toEqual(hull());
    expect(setMaterial(hull(), "r", "rust").materials).toEqual({ r: "rust" });
    expect(validateSprite(setMaterial(hull(), "r", "rust"))).toEqual([]);
    const only = { ...hull(), palette: { ...hull().palette, C: "#123456" } };
    expect(unusedChars(only)).toEqual(["C"]);
    const inDecal = withDecals(only, "rusted", {
      ...decalsOf(only, "rusted"),
      frames: [
        ["C..", "..."],
        ["...", "..."],
      ],
    });
    expect(unusedChars(inDecal)).toEqual([]);
  });

  test("numbered variants with a colour or a decal of their own are no colour cycle", () => {
    const base: SpriteFile = {
      ...hull(),
      decals: undefined,
      slices: undefined,
      variants: {
        "glow 1": { A: "#ff0000", B: "#880000" },
        "glow 2": { A: "#880000", B: "#ff0000" },
      },
    };
    expect(cyclesOf(base).map((c) => c.name)).toEqual(["glow"]);
    expect(cyclesOf({ ...base, decals: { "glow 2": [["A..", "..."], []] } })).toEqual([]);
  });
});
