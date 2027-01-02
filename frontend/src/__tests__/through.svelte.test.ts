// Selecting through every slice: a piece that runs through the thing moves as one, and the
// slices it is not on stay as they are.
import { mount, unmount } from "svelte";
import { beforeEach, expect, test } from "vitest";

import App from "../App.svelte";
import {
  beginTurn,
  clearSelection,
  copySelection,
  cutSelection,
  deleteSelection,
  dropPaste,
  editor,
  flipSelection,
  hasSelection,
  history,
  loadSprite,
  mirrorFrom,
  nudgeSelection,
  pasteClipboard,
  selectBox,
  selectColour,
  selection,
  selectNode,
  selectShapeAt,
  setThrough,
  setTool,
  stepSlice,
  turning,
  turnTo,
  undoEdit,
} from "../lib/editor.svelte";
import { endLook, space } from "../lib/space.svelte";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const KEYS = ["A", "B", "C", "D"];
/** A pillar two wide in each slice's own colour, on a floor; the last slice has the floor alone. */
const slice = (ch: string) => [
  "........",
  ch === "D" ? "........" : `....${ch}${ch}..`,
  ch === "D" ? "........" : `....${ch}${ch}..`,
  "FFFFFFFF",
];
const deep = () => ({
  ...{ name: "deep", w: 8, h: 4, frames: [slice("A")] },
  palette: { A: "#ff0000", B: "#00ff00", C: "#0000ff", D: "#ffff00", F: "#888888" },
  slices: KEYS.slice(1).map((ch) => ({ frames: [slice(ch)] })),
});

let host: HTMLElement;
beforeEach(async () => {
  host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.appendChild(host);
  const app = mount(App, { target: host });
  await sleep(60);
  loadSprite(structuredClone(deep()), "deep.json");
  setTool("select");
  setThrough(true);
  await sleep(80);
  return () => {
    setThrough(false);
    setTool("pencil");
    unmount(app);
    host.remove();
  };
});

/** Row `y` of every slice, the front first. */
const row = (y: number) =>
  [editor.sprite, ...(editor.sprite.slices ?? [])].map((s) => s.frames[0][y]);
const PILLARS = ["....AA..", "....BB..", "....CC..", "........"];
const pillar = () => selectBox({ x: 4, y: 0 }, { x: 5, y: 2 });

const canvas = () => host.querySelector('[data-testid="canvas"]') as HTMLCanvasElement;
const drag = async (...path: [number, number][]) => {
  const send = (type: string, [x, y]: [number, number]) => {
    const r = canvas().getBoundingClientRect();
    const { w, h } = editor.sprite;
    canvas().dispatchEvent(
      new PointerEvent(type, {
        ...{ bubbles: true, pointerId: 1, pointerType: "mouse", button: 0 },
        clientX: r.left + ((x + 0.5) / w) * r.width,
        clientY: r.top + ((y + 0.5) / h) * r.height,
      }),
    );
  };
  send("pointerdown", path[0]);
  for (const p of path.slice(1)) send("pointermove", p);
  send("pointerup", path[path.length - 1]);
  await sleep(30);
};
const press = (key: string, more: KeyboardEventInit = {}) =>
  window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...more }));

test("one box and one drag move the piece on every slice, as one undo step", async () => {
  await drag([4, 0], [5, 2]);
  const before = history.undo;
  await drag([4, 1], [3, 1], [2, 1]);
  expect(row(1)).toEqual(["..AA....", "..BB....", "..CC....", "........"]);
  expect(row(3)).toEqual(Array(4).fill("FFFFFFFF"));
  expect(history.undo).toBe(before + 1);
  undoEdit();
  expect(row(1)).toEqual(PILLARS);
});

test("⇧M takes the slice in hand alone, and back", async () => {
  press("M", { shiftKey: true });
  expect(editor.through).toBe(false);
  expect(editor.tool).toBe("select");
  pillar();
  nudgeSelection(-1, 0);
  expect(row(1)).toEqual(["...AA...", ...PILLARS.slice(1)]);
  undoEdit();
  press("M", { shiftKey: true });
  pillar();
  nudgeSelection(-1, 0);
  expect(row(1)[1]).toBe("...BB...");
});

test("what it passes over comes back on the slice it was on", () => {
  pillar();
  nudgeSelection(0, 1);
  expect(row(3)).toEqual(["FFFFAAFF", "FFFFBBFF", "FFFFCCFF", "FFFFFFFF"]);
  nudgeSelection(0, -1);
  expect(row(3)).toEqual(Array(4).fill("FFFFFFFF"));
  expect(row(1)).toEqual(PILLARS);
});

test("on another slice the selection is still there, and a move goes on where it was", () => {
  pillar();
  nudgeSelection(0, 1);
  const before = history.undo;
  selectNode(["#2"]);
  expect(selection.cells.size).toBe(6);
  nudgeSelection(0, -1);
  expect(history.undo).toBe(before);
  expect(row(3)).toEqual(Array(4).fill("FFFFFFFF"));
  selectNode(["#2"]);
  expect(hasSelection()).toBe(false);
});

test("delete, copy, cut and paste take every slice", () => {
  pillar();
  copySelection();
  expect(editor.status).toBe("copied 2×3×4");
  deleteSelection();
  expect(row(1)).toEqual(Array(4).fill("........"));
  pasteClipboard({ x: 0, y: 0 });
  expect(row(1)).toEqual(["AA......", "BB......", "CC......", "........"]);
  press("Escape");
  expect(row(1), "Esc left the paste on a slice").toEqual(Array(4).fill("........"));
  undoEdit();
  pillar();
  cutSelection();
  expect(row(2)).toEqual(Array(4).fill("........"));
});

test("the gap a move leaves is closed by a strip copied from beside it", () => {
  selectBox({ x: 0, y: 1 }, { x: 4, y: 2 });
  nudgeSelection(-1, 0);
  expect(row(1)).toEqual(["...A.A..", "...B.B..", "...C.C..", "........"]);
  selectBox({ x: 5, y: 1 }, { x: 5, y: 2 });
  copySelection();
  pasteClipboard();
  nudgeSelection(-1, 0);
  dropPaste();
  expect(row(1)).toEqual(["...AAA..", "...BBB..", "...CCC..", "........"]);
});

test("copied through the slices, pasted on one it is that slice's own", () => {
  pillar();
  selectNode(["#1"]);
  copySelection();
  setThrough(false);
  selectNode([]);
  pasteClipboard({ x: 0, y: 0 });
  expect(row(1)).toEqual(["BB..AA..", ...PILLARS.slice(1)]);
});

test("a flip turns every slice about the same middle", () => {
  selectBox({ x: 2, y: 1 }, { x: 5, y: 2 });
  flipSelection("h");
  expect(row(1)).toEqual(["..AA....", "..BB....", "..CC....", "........"]);
});

test("a shape painted on other slices alone is there to pick", () => {
  selectNode(["#3"]);
  selectShapeAt(4, 1);
  expect(selection.cells.has("4,1")).toBe(true);
  deleteSelection();
  expect(row(1)).toEqual(Array(4).fill("........"));
});

test("cut from the side it goes through the slices as they are then", () => {
  turnTo("right");
  expect(editor.sprite.slices?.length).toBe(7);
  const painted = () =>
    [editor.sprite, ...(editor.sprite.slices ?? [])].map((s) => s.frames[0][1].trim());
  const was = painted();
  selectBox({ x: 0, y: 1 }, { x: 3, y: 1 });
  deleteSelection();
  expect(was.some((r) => /[ABC]/.test(r))).toBe(true);
  expect(painted().every((r) => r === "....")).toBe(true);
});

test("mirrored as selected, every slice is; turned, none is", () => {
  pillar();
  mirrorFrom("right", true);
  expect(row(1)).toEqual(["..AAAA..", "..BBBB..", "..CCCC..", "........"]);
  pillar();
  beginTurn(false);
  expect(turning.on).toBe(false);
  expect(editor.statusBad).toBe(true);
});

test("half over the edge and put down, the rest moves by what it is moved", () => {
  setThrough(false);
  pillar();
  nudgeSelection(-5, 0);
  expect(row(1)[0]).toBe("A.......");
  dropPaste();
  nudgeSelection(2, 0);
  expect(row(1)[0]).toBe("..A.....");
});

test("picked by colour, only that colour goes, on every slice it is on", () => {
  // The front has floor where the slices behind it have their pillars.
  loadSprite(
    { ...deep(), frames: [[...slice("A").slice(0, 2), "....FF..", "FFFFFFFF"]] },
    "d.json",
  );
  selectColour("F");
  expect(selection.cells.size).toBe(10);
  nudgeSelection(0, -1);
  expect(row(1)).toEqual(["....FF..", "....BB..", "....CC..", "........"]);
  expect(row(2)[1], "the floor of the others comes down on them").toBe("FFFFFFFF");
  undoEdit();
  selectColour("F");
  deleteSelection();
  expect(row(2)).toEqual(["........", "....BB..", "....CC..", "........"]);
  expect(row(3)).toEqual(Array(4).fill("........"));
  expect(editor.status).toBe("deleted on 4 of 4 layers");
});

test("a box added to a colour takes all that is in it, and the colour stays a colour", () => {
  selectColour("B");
  selectBox({ x: 0, y: 3 }, { x: 1, y: 3 }, false, true);
  deleteSelection();
  expect(row(1)).toEqual(["....AA..", "........", "....CC..", "........"]);
  expect(row(3)).toEqual(Array(4).fill("..FFFFFF"));
});

test("on this slice only, a colour picked on them all leaves the cells other slices have it in", () => {
  selectColour("B");
  setThrough(false);
  expect(hasSelection()).toBe(false);
});

test("⇧M takes up Select from another tool, and the pencil's cut is of its own slice", () => {
  setTool("pencil");
  cutSelection();
  expect(row(1)).toEqual(["........", ...PILLARS.slice(1)]);
  undoEdit();
  press("M", { shiftKey: true });
  expect([editor.tool, editor.through]).toEqual(["select", true]);
  press("m", { shiftKey: true });
  expect([editor.tool, editor.through]).toEqual(["select", false]);
});

test("M selects on this slice, ⇧M through every one, and the button in the rail says which", async () => {
  const button = () => host.querySelector<HTMLButtonElement>('.rail [aria-label="Select"]')!;
  const shown = () => [button().querySelector(".key")!.textContent, button().title.split("\n")[0]];
  const says = "Select: takes a box of pixels, to move, copy or delete";
  expect(shown()).toEqual([
    "⇧M",
    "Select through: takes a box of pixels, to move, copy or delete, on every layer (⇧M)",
  ]);
  const icon = button().querySelector("svg")!.innerHTML;
  pillar();
  press("m");
  await sleep(20);
  expect([editor.tool, editor.through, selection.cells.size]).toEqual(["select", false, 6]);
  expect(shown()).toEqual(["M", `${says} (M)`]);
  expect(button().querySelector("svg")!.innerHTML).not.toBe(icon);
  nudgeSelection(-1, 0);
  expect(row(1)).toEqual(["...AA...", ...PILLARS.slice(1)]);
  // With Move in hand it is ⇧M both ways, as M takes up Select.
  setTool("move");
  press("M", { shiftKey: true });
  expect([editor.tool, editor.through]).toEqual(["move", true]);
  button().click();
  expect([editor.tool, editor.through], "pressed, it is as the button shows").toEqual([
    "select",
    true,
  ]);
});

test("Caps Lock makes no other key of a letter", () => {
  setTool("pencil");
  press("M");
  expect([editor.tool, editor.through]).toEqual(["select", false]);
  press("m", { shiftKey: true });
  expect(editor.through).toBe(true);
  const onion = editor.onion;
  press("N");
  expect(editor.onion).toBe(!onion);
  press("N");
});

test("the switch is above the canvas, for Move too, and not for a part or a flat sprite", async () => {
  const button = () => host.querySelector<HTMLButtonElement>('[aria-label="Select through"]');
  // As the rail has it: with the pencil in hand, what Select is to do next.
  for (const tool of ["move", "pencil", "select"] as const) {
    setTool(tool);
    await sleep(20);
    expect(button()!.ariaPressed).toBe("true");
  }
  setTool("pencil");
  button()!.click();
  await sleep(20);
  expect([editor.tool, editor.through, button()!.ariaPressed]).toEqual(["pencil", false, "false"]);
  button()!.click();
  await sleep(20);
  expect([editor.tool, editor.through, button()!.ariaPressed]).toEqual(["select", true, "true"]);
  setThrough(false);
  const part = { name: "lid", x: 0, y: 0, w: 1, h: 1, palette: { A: "#ff0000" }, frames: [["A"]] };
  loadSprite({ ...deep(), parts: [part] }, "deep.json");
  selectNode(["lid"]);
  await sleep(20);
  expect(button(), "a part's own settings are there").toBe(null);
  press("M", { shiftKey: true });
  expect([editor.through, editor.status, editor.statusBad]).toEqual([
    false,
    "a part has no layers to go through",
    true,
  ]);
  loadSprite({ ...deep(), slices: undefined }, "flat.json");
  await sleep(20);
  expect(button()).toBe(null);
});

test("< and > step the slices, the selection kept, and stop at the ends", async () => {
  const at = () => host.querySelector('[data-testid="depth"] output')!.textContent!.trim();
  pillar();
  press("<");
  await sleep(20);
  expect(at()).toBe("0 / 3");
  for (let i = 0; i < 2; i++) press(">");
  await sleep(20);
  expect([at(), selection.cells.size]).toEqual(["2 / 3", 6]);
  stepSlice(2);
  expect(editor.path).toEqual(["#2"]);
  host.querySelector<HTMLButtonElement>('[aria-label="Next layer"]')!.click();
  await sleep(20);
  expect(host.querySelector<HTMLButtonElement>('[aria-label="Next layer"]')!.disabled).toBe(true);
});

test("under the canvas is what else the tool in hand does", async () => {
  const more = () => host.querySelector('[data-testid="more"]')?.textContent?.trim();
  expect(more()).toBe(
    "Select through: M this layer only · ⇧ adds · ⌥ painted cells only · drag the selection moves the pixels",
  );
  setTool("pencil");
  await sleep(20);
  expect(more()).toBe(
    "Pencil: [ ] brush size · ⇧ straight line from the last point · ⌘ second colour",
  );
  setTool("rect", true);
  await sleep(20);
  expect(more()).toBe("Filled rect: R outline · ⇧ square · ⌘ second colour");
});

test("seen in 3D, the selection is a box one slice thick, or through them all", async () => {
  const box = () =>
    [...host.querySelectorAll<SVGGElement>('.turned [data-testid="selection-box"] path.ants')].map(
      (path) => path.getBBox(),
    )[0];
  pillar();
  // From its right, slices go across and rows down.
  space.view = { yaw: Math.PI / 2 - 1e-9, pitch: 0, scale: 10, tx: 0, ty: 0 };
  space.looking = true;
  await sleep(30);
  expect([box().width, box().height].map(Math.round)).toEqual([40, 30]);
  selectNode(["#1"]);
  press("m");
  space.cut = false;
  pillar();
  await sleep(30);
  expect([box().width, box().height].map(Math.round)).toEqual([10, 30]);
  clearSelection();
  await sleep(30);
  expect(box()).toBe(undefined);
  endLook();
});
