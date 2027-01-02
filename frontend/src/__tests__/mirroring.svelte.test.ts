// The mirror: what is drawn on one half goes on the other, with every tool, on the sprite's own
// halves whichever way it is cut; what differed before stays.
import { mount, unmount } from "svelte";
import { beforeEach, expect, test } from "vitest";

import App from "../App.svelte";
import {
  applyTurn,
  beginTurn,
  cancelPaste,
  copySelection,
  deleteSelection,
  editor,
  fillAt,
  flipSelection,
  halvesNow,
  history,
  loadSprite,
  mirrorFrom,
  nudgeSelection,
  paint,
  pasteClipboard,
  pickUnlike,
  selectBox,
  selection,
  selectNode,
  setThrough,
  setTool,
  setTurn,
  toggleHalves,
  toggleMirror,
  turnTo,
  undoEdit,
} from "../lib/editor.svelte";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PALETTE = { R: "#ff0000", G: "#00ff00", B: "#0000ff" };
const flat = (...rows: string[]) => ({
  ...{ name: "flat", w: rows[0].length, h: rows.length, palette: PALETTE },
  frames: [rows],
});
/** Four slices deep: its flanks alike but for a letter on the front one, its nose lower than its
 *  tail. */
const car = () => ({
  ...flat("......", ".RRGR.", "RRRRR."),
  slices: [
    { frames: [["......", ".R..R.", "RRRRR."]] },
    { frames: [["......", ".R..R.", "RRRRR."]] },
    { frames: [["......", ".RRRR.", "RRRRR."]] },
  ],
});

let host: HTMLElement;
beforeEach(async () => {
  localStorage.removeItem("sprite-editor:mirrors");
  host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.appendChild(host);
  const app = mount(App, { target: host });
  await sleep(40);
  return () => {
    setThrough(false);
    setTool("pencil");
    unmount(app);
    host.remove();
  };
});

let files = 0;
const open = (sprite: ReturnType<typeof flat>, ink = "B") => {
  loadSprite(structuredClone(sprite), `${files++}.json`);
  editor.ink = ink;
  setTool("pencil");
};
const rows = (n = 0) =>
  (n ? editor.sprite.slices![n - 1] : editor.sprite).frames[editor.frame] as string[];
const row = (y: number) => [0, 1, 2, 3].map((n) => rows(n)[y]);

test("a stroke goes on both halves and is one step to undo", () => {
  open(flat("......", "......"));
  toggleMirror();
  expect(halvesNow()).toEqual(["left-right"]);
  paint([[0, 0]], true);
  paint([[1, 1]], false);
  expect(rows()).toEqual(["B....B", ".B..B."]);
  setTool("eraser");
  paint([[5, 0]], true);
  expect(rows()[0]).toBe("......");
  undoEdit();
  undoEdit();
  expect(rows()).toEqual(["......", "......"]);
});

test("drawn over in the colour it has, the other half is made alike", () => {
  open(flat("B....."));
  toggleHalves("left-right");
  paint([[0, 0]], true);
  expect(rows()).toEqual(["B....B"]);
  undoEdit();
  expect(rows()).toEqual(["B....."]);
});

test("a stroke that starts on its own colour can be undone", () => {
  open(flat("B....."));
  paint([[0, 0]], true);
  paint([[1, 0]], false);
  expect(rows()).toEqual(["BB...."]);
  expect(history.undo).toBe(1);
  undoEdit();
  expect(rows()).toEqual(["B....."]);
});

test("a fill goes over what it fills on the other half, and leaves a letter there", () => {
  open(flat("RR.RGR"));
  toggleHalves("left-right");
  fillAt(0, 0);
  expect(rows()).toEqual(["BB.RGB"]);
});

test("the two halves most alike are the ones mirrored first: a car's flanks", () => {
  open(car());
  toggleMirror();
  expect(halvesNow()).toEqual(["front-back"]);
  paint([[1, 0]], true);
  expect(row(0)).toEqual([".B....", "......", "......", ".B...."]);
  selectNode(["#1"]);
  setTool("pencil");
  paint([[2, 1]], true);
  expect(row(1)).toEqual([".RRGR.", ".RB.R.", ".RB.R.", ".RRRR."]);
});

test("they are the same two halves cut another way", () => {
  open(car());
  toggleMirror();
  turnTo("top");
  setTool("pencil");
  editor.ink = "B";
  selectNode([]);
  paint([[2, 0]], true);
  turnTo("front");
  expect(row(0)).toEqual(["..B...", "......", "......", "..B..."]);
});

test("a selection moved takes its image the other way, with what that has of its own", () => {
  open(flat("RR..GR", "......"));
  toggleHalves("left-right");
  selectBox({ x: 0, y: 0 }, { x: 1, y: 0 });
  nudgeSelection(0, 1);
  expect(rows()).toEqual(["......", "RR..GR"]);
  nudgeSelection(1, 0);
  expect(rows()[1]).toBe(".RRGR.");
  nudgeSelection(-1, -1);
  expect(rows()).toEqual(["RR..GR", "......"]);
  expect(history.undo).toBe(1);
});

test("selected on both halves, it all goes as it is moved", () => {
  open(flat("RRRRRR", "......"));
  toggleHalves("top-bottom");
  toggleHalves("left-right");
  selectBox({ x: 0, y: 0 }, { x: 5, y: 1 });
  nudgeSelection(1, 0);
  expect(rows()).toEqual([".RRRRR", "......"]);
});

test("a letter on one flank stays as the other flank's cells are moved with it", () => {
  open(car());
  toggleMirror();
  selectBox({ x: 2, y: 1 }, { x: 3, y: 1 });
  nudgeSelection(0, -1);
  expect([rows(0), rows(3)]).toEqual([
    ["..RG..", ".R..R.", "RRRRR."],
    ["..RR..", ".R..R.", "RRRRR."],
  ]);
});

test("through every slice, both flanks are in hand already", () => {
  open(car());
  toggleMirror();
  setTool("select");
  setThrough(true);
  selectBox({ x: 0, y: 1 }, { x: 5, y: 1 });
  nudgeSelection(1, 0);
  expect(row(1)).toEqual(["..RRGR", "..R..R", "..R..R", "..RRRR"]);
  copySelection();
  pasteClipboard({ x: 0, y: 0 });
  expect(row(0)).toEqual([".RRGR.", ".R..R.", ".R..R.", ".RRRR."]);
});

test("deleted, pasted, flipped and turned, the image goes along", () => {
  open(flat("RG..GR", "......", "......"));
  toggleHalves("left-right");
  selectBox({ x: 0, y: 0 }, { x: 1, y: 0 });
  copySelection();
  deleteSelection();
  expect(rows()[0]).toBe("......");
  pasteClipboard({ x: 1, y: 1 });
  expect(rows()[1]).toBe(".RGGR.");
  nudgeSelection(-1, 0);
  expect(rows()[1]).toBe("RG..GR");
  cancelPaste();
  expect(rows()[1]).toBe("......");
  undoEdit();
  selectBox({ x: 0, y: 0 }, { x: 1, y: 0 });
  flipSelection("h");
  expect(rows()[0]).toBe("GR..RG");
  undoEdit();
  selectBox({ x: 0, y: 0 }, { x: 1, y: 1 });
  beginTurn(false);
  setTurn(90);
  expect(rows().slice(0, 2)).toEqual([".R..R.", ".G..G."]);
  applyTurn();
  nudgeSelection(0, 1);
  expect(rows()).toEqual(["......", ".R..R.", ".G..G."]);
  undoEdit();
  expect(rows()).toEqual(["RG..GR", "......", "......"]);
});

test("a hidden slice stays as it is", () => {
  open(car());
  toggleMirror();
  editor.hidden = { "#3": true };
  paint([[0, 0]], true);
  expect(row(0)).toEqual(["B.....", "......", "......", "......"]);
});

test("the row above the canvas counts what differs, and picks it slice by slice", async () => {
  open(car());
  await sleep(20);
  const bar = host.querySelector('[aria-label="Mirrored halves"]')!;
  const said = () => bar.textContent!.replace(/\s+/g, " ").trim();
  const over = () =>
    [...bar.querySelectorAll("[aria-pressed]")].map((b) => [b.ariaLabel, b.ariaPressed]);
  expect([said(), over()]).toEqual([
    "Mirror",
    [
      ["Left and right", "false"],
      ["Top and bottom", "false"],
      ["Front and back", "false"],
    ],
  ]);
  (host.querySelector('nav [aria-label="Mirror"]') as HTMLElement).click();
  await sleep(20);
  expect(said()).toBe("1 cell differs Copy a half… Mirror");
  expect(over()[2]).toEqual(["Front and back", "true"]);
  bar.querySelector<HTMLElement>('[title^="Select the cells"]')!.click();
  await sleep(20);
  expect([...selection.cells.keys()]).toEqual(["3,1"]);
  expect(editor.path).toEqual([]);
  expect(editor.status).toBe("1 cell differs between layer 0 and layer 3");
  pickUnlike();
  expect(editor.path).toEqual(["#3"]);
  // Picked there, either half can be the one kept.
  mirrorFrom("front", true);
  expect(rows(3)[1]).toBe(".RRGR.");
  await sleep(20);
  expect(said()).toBe("alike Mirror");
  const press = (label: string) =>
    bar.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click();
  press("Front and back");
  expect(halvesNow()).toEqual([]);
  press("Top and bottom");
  expect(halvesNow(), "on from here too").toEqual(["top-bottom"]);
});

test("its line is drawn where it is mirrored, and S turns it on and off", async () => {
  open(flat("......", "......"));
  const s = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "s" }));
  const line = () => host.querySelector('[data-testid="mirror-line"] path')?.getAttribute("d");
  s();
  await sleep(20);
  expect(line()).toBe("M3 0v2");
  toggleHalves("top-bottom");
  await sleep(20);
  expect(line()).toBe("M3 0v2M0 1h6");
  s();
  await sleep(20);
  expect(line()).toBeUndefined();
  s();
  expect(halvesNow()).toEqual(["left-right", "top-bottom"]);
});

test("which halves are mirrored is kept for each file", async () => {
  open(flat("......"));
  toggleMirror();
  await sleep(20);
  loadSprite(flat("RG"), "other.json");
  await sleep(20);
  expect(halvesNow()).toEqual([]);
  loadSprite(flat("......"), `${files - 1}.json`);
  await sleep(20);
  expect(halvesNow()).toEqual(["left-right"]);
});
