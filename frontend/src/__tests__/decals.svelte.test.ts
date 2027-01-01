// Decals in hand: with a variant shown, every tool can draw on that variant alone. What is checked
// is that the drawing all variants share is never touched by it, nor the decals by the drawing.
import { decalNames } from "dab-core";
import { mount, unmount } from "svelte";
import { beforeEach, expect, test } from "vitest";

import App from "../App.svelte";
import {
  addOwnColour,
  beginTurn,
  clearDecals,
  copySelection,
  cutFileFrom,
  cutSelection,
  decalsNow,
  drawDecals,
  editor,
  exportPlan,
  fillAt,
  loadSprite,
  nudgeSelection,
  paint,
  pasteClipboard,
  pickAt,
  redoEdit,
  removeOwnColour,
  removeVariant,
  renameChar,
  renameVariant,
  selectBox,
  selectNode,
  selectShapeAt,
  setThrough,
  setTool,
  shownVariant,
  toggleHalves,
  turning,
  turnTo,
  undoEdit,
} from "../lib/editor.svelte";
import { endPeek, peek, startPeek } from "../lib/peek.svelte";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A hull two slices deep, with a hole in it, rust on it that only `rusted` has, and a stripe of
 *  another colour across. */
const HULL = () => ({
  name: "hull",
  w: 4,
  h: 3,
  palette: { A: "#ff0000", B: "#0000ff" },
  variants: { rusted: { r: "#aa5500" }, steel: { A: "#888888" } },
  frames: [["AAAA", "BB.B", "AAAA"]],
  decals: { rusted: [["r...", "....", "...."]] },
  slices: [{ name: "back", frames: [["AAAA", "BBBB", "AAAA"]] }],
});

let host: HTMLElement;
beforeEach(async () => {
  host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.appendChild(host);
  const mounted = mount(App, { target: host });
  await sleep(40);
  loadSprite(structuredClone(HULL()), "hull.json");
  editor.variant = "rusted";
  editor.ink = "B";
  setTool("pencil");
  setThrough(false);
  await sleep(40);
  return () => {
    endPeek();
    unmount(mounted);
    host.remove();
  };
});

const shared = () => editor.sprite.frames[0];
const rust = () => editor.sprite.decals?.rusted?.[0];
const key = (k: string) =>
  window.dispatchEvent(new KeyboardEvent("keydown", { key: k, code: `Key${k.toUpperCase()}` }));
/** The colour the canvas shows at a cell. */
const seenAt = (x: number, y: number) => {
  const canvas = host.querySelector<HTMLCanvasElement>('[data-testid="canvas"]')!;
  return [...canvas.getContext("2d")!.getImageData(x, y, 1, 1).data].slice(0, 3);
};

test("drawn in one variant alone, and only on what is drawn", () => {
  drawDecals(true);
  expect(decalsNow()).toBe("rusted");
  paint(
    [
      [1, 1],
      [2, 1],
    ],
    true,
  );
  expect(rust()).toEqual(["r...", ".B..", "...."]);
  expect(shared()).toEqual(HULL().frames[0]);
  paint([[2, 1]], true);
  expect(editor.status).toContain("only on what is drawn");
  undoEdit();
  expect(rust()).toEqual(["r...", "....", "...."]);
  redoEdit();
  expect(rust()).toEqual(["r...", ".B..", "...."]);
});

test("the eraser takes a decal off, and what is under it is as it was", () => {
  drawDecals(true);
  setTool("eraser");
  paint([[0, 0]], true);
  expect(editor.sprite.decals).toBeUndefined();
  expect(shared()).toEqual(HULL().frames[0]);
});

test("the drawing and the other variants never get a decal, nor lose one", async () => {
  paint([[0, 0]], true);
  expect(shared()[0]).toBe("BAAA");
  expect(rust()).toEqual(["r...", "....", "...."]);
  expect(editor.status).toContain("decal over this");
  // Another variant shown has the drawing in hand, and so has the first once it is back.
  drawDecals(true);
  editor.variant = "steel";
  expect(decalsNow()).toBeNull();
  paint([[1, 0]], true);
  expect(shared()[0]).toBe("BBAA");
  expect(editor.sprite.decals?.steel).toBeUndefined();
  await sleep(20);
  editor.variant = "rusted";
  await sleep(20);
  expect(decalsNow()).toBeNull();
});

test("the status bar says that only one variant is drawn on, and stops it", async () => {
  const stop = () =>
    [...host.querySelectorAll<HTMLButtonElement>(".status button")].find(
      (b) => b.textContent?.trim() === "Stop",
    );
  expect(stop()).toBeUndefined();
  drawDecals(true);
  await sleep(20);
  expect(stop()!.parentElement!.textContent).toContain("Drawing only in rusted");
  stop()!.click();
  await sleep(20);
  expect([decalsNow(), stop()]).toEqual([null, undefined]);
});

test("a borrowed part has no decals of its own here, and says so", async () => {
  const hull = { ...HULL(), parts: [{ name: "wheel", use: "wheel", x: 0, y: 0 }] };
  loadSprite(structuredClone(hull), "hull.json");
  editor.variant = "rusted";
  selectNode(["wheel"]);
  drawDecals(true);
  expect(decalsNow()).toBeNull();
  expect([editor.status, editor.statusBad]).toEqual([
    "wheel draws wheel — open that sprite to change it",
    true,
  ]);
});

test("a fill takes the panel that is seen, up to the decals on it", () => {
  drawDecals(true);
  fillAt(3, 0);
  expect(rust()).toEqual(["rBBB", "....", "...."]);
  expect(shared()).toEqual(HULL().frames[0]);
});

test("a colour of the variant's own is picked with its decals, and refused by the drawing", () => {
  editor.ink = "r";
  paint([[1, 0]], true);
  expect(shared()).toEqual(HULL().frames[0]);
  expect(editor.status).toContain("rusted alone");
  pickAt(0, 0);
  expect(editor.ink).toBe("r");
  expect(decalsNow()).toBe("rusted");
  paint([[1, 0]], true);
  expect(rust()?.[0]).toBe("rr..");
  // From slice to slice the same colour stays in hand.
  selectNode(["#1"]);
  expect(editor.ink).toBe("r");
  paint([[3, 1]], true);
  expect(editor.sprite.slices?.[0].decals).toEqual({ rusted: [["....", "...r", "...."]] });
});

test("its own colours are added, renamed and removed with the decals in them", () => {
  addOwnColour("#123456");
  const ch = editor.ink;
  expect(editor.sprite.variants?.rusted[ch]).toBe("#123456");
  expect(editor.sprite.palette).toEqual(HULL().palette);
  paint([[1, 0]], true);
  renameChar(ch, "z");
  expect(rust()?.[0]).toBe("rz..");
  expect(editor.ink).toBe("z");
  removeOwnColour("z");
  expect(rust()?.[0]).toBe("r...");
  expect(editor.sprite.variants?.rusted).toEqual({ r: "#aa5500" });
});

test("selected, moved and pasted as the drawing is", () => {
  drawDecals(true);
  selectShapeAt(0, 0);
  nudgeSelection(1, 0);
  nudgeSelection(1, 0);
  expect(rust()?.[0]).toBe("..r.");
  // Over the hole there is nothing to be on, and past it the decal is back.
  nudgeSelection(0, 1);
  expect(editor.sprite.decals).toBeUndefined();
  nudgeSelection(0, 1);
  expect(rust()).toEqual(["....", "....", "..r."]);
  expect(shared()).toEqual(HULL().frames[0]);
  copySelection();
  pasteClipboard({ x: 0, y: 0 });
  expect(rust()).toEqual(["r...", "....", "..r."]);
  cutSelection();
  expect(rust()).toEqual(["....", "....", "..r."]);
  // On the drawing the variant's own colour has no meaning.
  drawDecals(false);
  pasteClipboard({ x: 0, y: 0 });
  expect(shared()).toEqual(HULL().frames[0]);
  expect(editor.status).toContain("rusted alone");
});

test("what moves in the drawing leaves the decals where they are", () => {
  selectBox({ x: 0, y: 1 }, { x: 1, y: 1 });
  nudgeSelection(0, -1);
  expect(shared()).toEqual(["BBAA", "...B", "AAAA"]);
  expect(rust()).toEqual(["r...", "....", "...."]);
});

test("the mirror draws decals on the other half too, and not where there is nothing", () => {
  loadSprite({ ...structuredClone(HULL()), slices: undefined } as never, "hull.json");
  editor.variant = "rusted";
  drawDecals(true);
  toggleHalves("left-right");
  editor.ink = "r";
  paint([[1, 1]], true);
  expect(rust()).toEqual(["r...", ".r..", "...."]);
  paint([[1, 2]], true);
  expect(rust()).toEqual(["r...", ".r..", ".rr."]);
  expect(shared()).toEqual(HULL().frames[0]);
});

test("kept through a turn of the file, a name and a variant's going", () => {
  turnTo("top");
  turnTo("front");
  expect(editor.sprite).toEqual(HULL());
  turnTo("top");
  cutFileFrom("top");
  expect(decalNames(editor.sprite)).toEqual(["rusted"]);
  turnTo("front");
  expect(rust()).toEqual(["r...", "....", "...."]);
  drawDecals(true);
  renameVariant("rusted", "old");
  expect(decalsNow()).toBe("old");
  expect(editor.sprite.decals).toEqual({ old: [["r...", "....", "...."]] });
  clearDecals("old");
  expect(editor.sprite.decals).toBeUndefined();
  undoEdit();
  removeVariant("old");
  expect(editor.sprite.decals).toBeUndefined();
  expect(decalsNow()).toBeNull();
});

test("an exported frame has its own decals, not another's", () => {
  const { slices: _, ...flat } = HULL();
  const frames = [flat.frames[0], flat.frames[0]];
  loadSprite({ ...flat, frames, decals: { rusted: [[], ["....", "....", "r.r."]] } }, "hull.json");
  editor.variant = "rusted";
  const colours = () => {
    const [{ body }] = exportPlan("png").poses;
    return body.frames[0].map((row) => [...row].map((ch) => body.palette[ch]).join(" "));
  };
  expect(colours().join()).not.toContain("#aa5500");
  editor.frame = 1;
  expect(colours()[2]).toBe("#aa5500 #ff0000 #aa5500 #ff0000");
});

test("a turn says why it will not, with decals in hand or on what is turned", () => {
  loadSprite({ ...structuredClone(HULL()), slices: undefined } as never, "hull.json");
  beginTurn(true);
  expect(turning.on).toBe(false);
  expect(editor.status).toContain("rusted has decals");
});

test("D has them in hand, the canvas shows them, and C looks under them", async () => {
  key("d");
  await sleep(40);
  expect(decalsNow()).toBe("rusted");
  const box = host.querySelector<HTMLInputElement>(".alone input")!;
  expect(box.checked).toBe(true);
  expect(box.parentElement?.textContent).toContain("Draw only in rusted");
  expect(seenAt(0, 0)).toEqual([0xaa, 0x55, 0]);
  startPeek();
  await sleep(40);
  expect(peek.on && shownVariant()).toBeNull();
  expect(seenAt(0, 0)).toEqual([0xff, 0, 0]);
  endPeek();
  box.click();
  await sleep(40);
  expect(decalsNow()).toBeNull();
  editor.variant = null;
  key("d");
  expect(decalsNow()).toBeNull();
  expect(editor.status).toContain("show one first");
});
