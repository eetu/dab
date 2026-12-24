// Marks: laid on one slice to draw by on the others. They must stay where they are whatever is
// done around them, and never reach the art or the file.
import { mount, unmount } from "svelte";
import { beforeEach, expect, test } from "vitest";

import App from "../App.svelte";
import {
  editor,
  loadSprite,
  marks,
  marksHere,
  padNode,
  recutSlices,
  redoEdit,
  resetMarks,
  selectBox,
  selectNode,
  setTool,
  stackSlices,
  undoEdit,
} from "../lib/editor.svelte";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const [W, H, DEEP] = [8, 6, 4];
const rows = Array.from({ length: H }, () => "A".repeat(W));
const deep = () => ({
  ...{ name: "deep", w: W, h: H, palette: { A: "#ff0000", B: "#00ff00" }, frames: [rows] },
  slices: Array.from({ length: DEEP - 1 }, () => ({ frames: [rows] })),
});

let host: HTMLElement;
const open = async () => {
  host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.appendChild(host);
  const app = mount(App, { target: host });
  await sleep(60);
  loadSprite(structuredClone(deep()), "deep.json");
  await sleep(80);
  return () => {
    unmount(app);
    host.remove();
  };
};

beforeEach(async () => {
  localStorage.removeItem("sprite-editor:marks");
  const stop = await open();
  resetMarks();
  setTool("mark");
  await sleep(20);
  return () => {
    setTool("pencil");
    stop();
  };
});

const canvas = () => host.querySelector('[data-testid="canvas"]') as HTMLCanvasElement;
const at = (x: number, y: number) => {
  const r = canvas().getBoundingClientRect();
  const { w, h } = editor.sprite;
  return {
    clientX: r.left + ((x + 0.5) / w) * r.width,
    clientY: r.top + ((y + 0.5) / h) * r.height,
  };
};
const send = (type: string, x: number, y: number) =>
  canvas().dispatchEvent(
    new PointerEvent(type, {
      ...{ bubbles: true, pointerId: 1, pointerType: "mouse", button: 0 },
      ...at(x, y),
    }),
  );
const drag = async (...path: [number, number][]) => {
  send("pointerdown", ...path[0]);
  for (const p of path.slice(1)) send("pointermove", ...p);
  send("pointerup", ...path[path.length - 1]);
  await sleep(30);
};
const cells = () => marksHere().map((m) => m.cells.map(({ x, y }) => `${x},${y}`).join(" "));
const shown = () => host.querySelectorAll('[data-testid="mark"]').length;

test("a spot stays put on every slice, over what is painted, and out of the file", async () => {
  await drag([3, 2]);
  expect(cells()).toEqual(["3,2"]);
  expect(marksHere()[0].cross).toBe(true);
  expect(editor.dirty, "a mark wrote to the document").toBe(false);
  for (const path of [["#1"], ["#3"], []]) {
    selectNode(path);
    await sleep(20);
    expect([cells(), shown()]).toEqual([["3,2"], 1]);
  }
  selectNode(["#2"]);
  setTool("pencil");
  editor.ink = "B";
  await drag([3, 2]);
  expect(editor.sprite.slices?.[1].frames[0][2]).toBe("AAABAAAA");
  undoEdit();
  expect(cells()).toEqual(["3,2"]);
});

test("a drag lays the line the line tool would draw, and a click on it takes it off", async () => {
  await drag([1, 1], [3, 3], [4, 4]);
  expect(cells()).toEqual(["1,1 2,2 3,3 4,4"]);
  expect(marksHere()[0].cross).toBe(false);
  await drag([3, 3]);
  expect(marks.list).toEqual([]);
});

test("a press on a mark wipes off every one the drag goes over", async () => {
  for (const [x, y] of [
    [1, 1],
    [4, 1],
    [6, 1],
    [4, 4],
  ] as [number, number][])
    await drag([x, y]);
  // One jump of the pointer over the second: a fast drag misses none.
  await drag([1, 1], [5, 1]);
  expect(cells()).toEqual(["6,1", "4,4"]);
  expect(marks.cleared.length).toBe(2);

  send("pointerdown", 6, 1);
  send("pointermove", 4, 4);
  expect(cells()).toEqual([]);
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  send("pointerup", 4, 4);
  await sleep(20);
  expect(cells().sort(), "Escape kept them off").toEqual(["4,4", "6,1"]);
});

test("⌥K clears every mark, and puts them back", async () => {
  await drag([1, 1]);
  await drag([3, 3], [6, 3]);
  const key = () =>
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "˚", code: "KeyK", altKey: true, bubbles: true }),
    );
  key();
  expect(marks.list).toEqual([]);
  expect(editor.status).toContain("2 marks cleared");
  key();
  expect(cells()).toEqual(["1,1", "3,3 4,3 5,3 6,3"]);
  expect(editor.tool).toBe("mark");
});

test("Escape lets go of one being dragged", async () => {
  send("pointerdown", 1, 1);
  send("pointermove", 4, 1);
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  send("pointerup", 4, 1);
  await sleep(20);
  expect(marks.list).toEqual([]);
});

test("it is at the same place in the thing from every side", async () => {
  selectNode(["#1"]);
  await sleep(20);
  await drag([3, 2]);
  recutSlices("down");
  await sleep(20);
  // From the top: the same column, and as far from the back as the slice it was laid on.
  expect(cells()).toEqual([`3,${DEEP - 1 - 1}`]);
  recutSlices("left");
  await sleep(20);
  expect(cells()).toEqual(["1,2"]);
  recutSlices("back");
  expect(cells()).toEqual(["3,2"]);
});

test("slices said to go another way keep their marks on the same cells", async () => {
  await drag([3, 2]);
  stackSlices("down");
  expect(cells()).toEqual(["3,2"]);
  undoEdit();
  expect(cells()).toEqual(["3,2"]);
  recutSlices("down");
  expect(cells()).toEqual([`3,${DEEP - 1}`]);
});

test("the outline of a selection can be marked, and goes with the art when the grid grows", async () => {
  selectBox({ x: 1, y: 1 }, { x: 2, y: 2 }, false, false);
  canvas().dispatchEvent(
    new MouseEvent("contextmenu", { bubbles: true, cancelable: true, ...at(5, 5) }),
  );
  await sleep(40);
  const item = [...document.querySelectorAll("[role=menuitem]")].find((e) =>
    e.textContent?.includes("Mark the outline"),
  ) as HTMLElement;
  item.click();
  await sleep(20);
  expect(cells()).toEqual(["1,1 2,1 1,2 2,2"]);
  padNode([], 2, 1, 0, 0);
  expect(cells()).toEqual(["3,2 4,2 3,3 4,3"]);
  undoEdit();
  expect(cells()).toEqual(["1,1 2,1 1,2 2,2"]);
  redoEdit();
  expect(cells()).toEqual(["3,2 4,2 3,3 4,3"]);
});

test("⇧K hides them, and they are there again when the file is opened again", async () => {
  await drag([3, 2]);
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "K", shiftKey: true, bubbles: true }));
  await sleep(20);
  expect([shown(), marks.list.length]).toEqual([0, 1]);

  loadSprite({ ...deep(), name: "other" }, "other.json");
  await sleep(40);
  expect(marks.list).toEqual([]);
  loadSprite(deep(), "deep.json");
  await sleep(40);
  expect([cells(), shown()]).toEqual([["3,2"], 1]);
});

test("a canvas size set while on a slice is the whole sprite's", async () => {
  selectNode(["#2"]);
  await sleep(20);
  padNode(["#2"], 2, 1, 0, 0);
  const { w, h, frames, slices } = editor.sprite;
  expect([w, h]).toEqual([W + 2, H + 1]);
  for (const grid of [frames[0], ...(slices ?? []).map((s) => s.frames[0])]) {
    expect([grid.length, grid[0].length]).toEqual([H + 1, W + 2]);
  }
});
