import { describe, expect, test } from "vitest";

import {
  addColour,
  addColours,
  alphaOf,
  blankSprite,
  cellColour,
  fromJson,
  movePaletteChar,
  PALETTE_CHARS,
  readPaletteFile,
  removeColour,
  renameChar,
  replaceColour,
  setMaterial,
  toJson,
  unusedChars,
  validateSprite,
  withAlpha,
  writePaletteFile,
} from "../src/index.ts";
import { sprite } from "./fixtures.ts";

describe("palette", () => {
  test("a new colour takes the next free character", () => {
    const out = addColour(blankSprite("x", 1, 1), "#123456");
    expect(Object.entries(out.palette)).toEqual([["A", "#123456"]]);
    expect(Object.keys(addColour(out, "#654321").palette)).toEqual(["A", "B"]);
  });

  test("dropping a colour erases the pixels that used it", () => {
    const out = removeColour(sprite(["AB.", "BA."], { A: "#000000", B: "#ffffff" }), "B");
    expect(out.frames[0]).toEqual(["A..", ".A."]);
    expect(out.palette).toEqual({ A: "#000000" });
  });

  test("a colour is replaced on every frame, slice and decal, and stays in the palette", () => {
    const s = {
      ...sprite(["AB."], { A: "#000000", B: "#ffffff" }),
      slices: [{ frames: [["BB."]] }],
      variants: { old: { B: "#333333" } },
      decals: { old: [["B.."]] },
    };
    const out = replaceColour(s, "B", "A");
    expect([out.frames, out.slices?.[0].frames, out.decals?.old]).toEqual([
      [["AA."]],
      [["AA."]],
      [["A.."]],
    ]);
    expect([out.palette, out.variants]).toEqual([s.palette, s.variants]);
    expect(replaceColour(s, "A", ".").frames).toEqual([[".B."]]);
    // Refused: a colour that is not there to draw with, and one that nothing is drawn in.
    expect(replaceColour(s, "B", "Z")).toBe(s);
    expect(replaceColour(out, "B", "A")).toBe(out);
  });

  test("renaming a character rewrites every pixel that used it", () => {
    const out = renameChar(sprite(["AA."], { A: "#000000" }), "A", "Z");
    expect(out.frames[0]).toEqual(["ZZ."]);
    expect(out.palette).toEqual({ Z: "#000000" });
  });

  test("a dropped or renamed colour leaves the variants valid", () => {
    const s = {
      ...sprite(["AB"], { A: "#000000", B: "#ffffff" }),
      variants: { night: { A: "#111111", B: "#222222" } },
    };
    const dropped = removeColour(s, "A");
    expect(dropped.variants).toEqual({ night: { B: "#222222" } });
    expect(validateSprite(dropped)).toEqual([]);
    const renamed = renameChar(s, "A", "Z");
    expect(renamed.variants).toEqual({ night: { Z: "#111111", B: "#222222" } });
    expect(validateSprite(renamed)).toEqual([]);
  });

  test("a dropped or renamed colour takes its material with it", () => {
    const s = { ...sprite(["AB"], { A: "#000000", B: "#ffffff" }), materials: { A: "rubber" } };
    const dropped = removeColour(s, "A");
    expect(dropped.materials).toBeUndefined();
    expect(validateSprite(dropped)).toEqual([]);
    const renamed = renameChar(s, "A", "Z");
    expect(renamed.materials).toEqual({ Z: "rubber" });
    expect(validateSprite(renamed)).toEqual([]);
  });

  test("a material set, changed and taken off, kept in the palette's order", () => {
    const s = sprite(["AB"], { A: "#000000", B: "#ffffff" });
    const both = setMaterial(setMaterial(s, "B", "steel"), "A", "rubber");
    expect(Object.entries(both.materials ?? {})).toEqual([
      ["A", "rubber"],
      ["B", "steel"],
    ]);
    expect(setMaterial(both, "B", "glass").materials).toEqual({ A: "rubber", B: "glass" });
    expect(setMaterial(setMaterial(both, "A", null), "B", null).materials).toBeUndefined();
    // Refused: a character with no colour, a name that is not a word.
    expect(setMaterial(s, "Z", "steel")).toBe(s);
    expect(setMaterial(s, "A", "Steel Wool")).toBe(s);
  });

  test("renaming onto a taken character is refused rather than merging two colours", () => {
    const s = sprite(["AB"], { A: "#000000", B: "#ffffff" });
    expect(renameChar(s, "A", "B")).toBe(s);
  });

  test("a colour can be moved, and the order is what the file keeps", () => {
    const s = sprite(["ABC"], { A: "#000000", B: "#111111", C: "#222222" });
    expect(Object.keys(movePaletteChar(s, "C", 0).palette)).toEqual(["C", "A", "B"]);
    expect(Object.keys(movePaletteChar(s, "A", 2).palette)).toEqual(["B", "C", "A"]);
    // The colours travel with their characters, and the pixels are untouched.
    const moved = movePaletteChar(s, "C", 0);
    expect(moved.palette).toEqual({ C: "#222222", A: "#000000", B: "#111111" });
    expect(moved.frames).toEqual(s.frames);
    expect(toJson(moved).indexOf('"C"')).toBeLessThan(toJson(moved).indexOf('"A"'));
  });

  test("moving nowhere, or off the end, is the palette it already was", () => {
    const s = sprite(["AB"], { A: "#000000", B: "#111111" });
    expect(movePaletteChar(s, "A", 0)).toBe(s);
    expect(movePaletteChar(s, "A", 9)).toBe(s);
    expect(movePaletteChar(s, "Z", 0)).toBe(s);
  });

  test("unused entries are reported so they can be swept up", () => {
    expect(unusedChars(sprite(["A."], { A: "#000000", Q: "#ffffff" }))).toEqual(["Q"]);
  });
});

describe("alpha", () => {
  test("a colour with no alpha digits is opaque", () => {
    expect(alphaOf("#ff0000")).toBe(255);
    expect(alphaOf("#ff000000")).toBe(0);
    expect(alphaOf("#ff000080")).toBe(128);
  });

  test("opaque is written the short way, so nothing gains digits it does not need", () => {
    expect(withAlpha("#ff0000", 255)).toBe("#ff0000");
    expect(withAlpha("#ff000080", 255)).toBe("#ff0000");
    expect(withAlpha("#ff0000", 128)).toBe("#ff000080");
    expect(withAlpha("#ff0000", 0)).toBe("#ff000000");
    // Clamped, and whole: half a step of alpha is not a thing.
    expect(withAlpha("#ff0000", 999)).toBe("#ff0000");
    expect(withAlpha("#ff0000", -5)).toBe("#ff000000");
  });

  test("a sprite with glass in it round-trips", () => {
    const s = sprite(["AB"], { A: "#3a7ad0", B: "#e8e8f04d" });
    const back = fromJson(toJson(s));
    expect("sprite" in back && back.sprite).toEqual(s);
    expect(cellColour(s, "B")).toBe("#e8e8f04d");
  });
});

describe("palette files", () => {
  test("Lospec's .hex and GIMP's .gpl read as colours, the rest skipped", () => {
    expect(readPaletteFile("ff0000\n#00FF00\n\nnot a colour\n0000ff80\n")).toEqual([
      "#ff0000",
      "#00ff00",
      "#0000ff80",
    ]);
    const gpl = "GIMP Palette\nName: test\nColumns: 4\n#\n255   0   0\tred\n  0 128 255\tsky\n";
    expect(readPaletteFile(gpl)).toEqual(["#ff0000", "#0080ff"]);
  });

  test("what is written reads back, in palette order", () => {
    const palette = { A: "#ff0000", B: "#0080ff", C: "#00ff0080" };
    expect(readPaletteFile(writePaletteFile(palette, "hex", "x"))).toEqual(Object.values(palette));
    // .gpl has no alpha: the see-through green comes back as its colour.
    expect(readPaletteFile(writePaletteFile(palette, "gpl", "x"))).toEqual([
      "#ff0000",
      "#0080ff",
      "#00ff00",
    ]);
  });

  test("colours land on the next free characters, skipping ones already there", () => {
    const s = sprite(["A"], { A: "#ff0000" });
    const out = addColours(s, ["#FF0000", "#00ff00", "#00ff00", "#0000ff"]);
    expect(out.sprite.palette).toEqual({ A: "#ff0000", B: "#00ff00", C: "#0000ff" });
    expect(out.added).toEqual(["B", "C"]);
    expect(out.skipped).toBe(2);
  });

  test("past the last free character the rest are skipped, not wrapped", () => {
    const many = Array.from(
      { length: PALETTE_CHARS.length + 5 },
      (_, i) => `#${i.toString(16).padStart(6, "0")}`,
    );
    const out = addColours(sprite(["."], {}), many);
    expect(out.added).toHaveLength(PALETTE_CHARS.length);
    expect(out.skipped).toBe(5);
  });
});
