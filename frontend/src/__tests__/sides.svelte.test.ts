// Turned to be drawn on from another side: the thing and its file stay as they are, and what is
// drawn from there is in the file where it belongs.
import { fromJson, type SpriteFile, stackSlices as stacked, toJson } from "dab-core";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, expect, test } from "vitest";

import App from "../App.svelte";
import {
  addLevel,
  adoptFromDisk,
  asFiled,
  cutFileFrom,
  editor,
  hasSelection,
  history,
  loadSprite,
  paint,
  redoEdit,
  removeLayer,
  renameLayer,
  selectBox,
  selectNode,
  stackSlices,
  turnTo,
  undoEdit,
} from "../lib/editor.svelte";
import { keptMarks, keptSides } from "../lib/persist";
import { endLook, face, isTurned, space, turnBy, viewNow, voxelsNow } from "../lib/space.svelte";
import { viewport } from "../lib/viewport.svelte";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 3 across, 2 high, 2 deep: ABC over DEF, GHI over JKL behind it. */
const box = (): SpriteFile => ({
  name: "box",
  w: 3,
  h: 2,
  palette: Object.fromEntries([..."ABCDEFGHIJKLX"].map((ch, i) => [ch, `#10${i + 10}20`])),
  frames: [["ABC", "DEF"]],
  slices: [{ name: "far", frames: [["GHI", "JKL"]] }],
});
const BOX = toJson(box());

let host: HTMLElement;
let app: Record<string, unknown>;
beforeEach(async () => {
  for (const key of Object.keys(localStorage))
    if (/:(marks|mirrors|sides)$/.test(key)) localStorage.removeItem(key);
  host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.append(host);
  app = mount(App, { target: host });
  await sleep(30);
  loadSprite(box(), "box.json");
  editor.ink = "X";
  await sleep(150);
});
afterEach(async () => {
  endLook();
  await unmount(app);
  host.remove();
});

test("turned, nothing of the file changes, and there is nothing to save or undo", () => {
  for (const side of ["top", "back", "right", "bottom", "left", "front"] as const) {
    turnTo(side);
    expect(editor.side).toBe(side);
    expect(toJson(asFiled()), side).toBe(BOX);
  }
  expect([editor.dirty, history.undo]).toEqual([false, 0]);
  expect(editor.sprite.slices![0].name).toBe("far");
});

test("each side is as it is seen from there", () => {
  const seen = (side: Parameters<typeof turnTo>[0]) => {
    turnTo(side);
    return editor.sprite.frames[0];
  };
  expect(seen("back")).toEqual(["IHG", "LKJ"]);
  expect(seen("top")).toEqual(["GHI", "ABC"]);
  expect(seen("bottom")).toEqual(["DEF", "JKL"]);
  expect(seen("right")).toEqual(["CI", "FL"]);
  expect(seen("left")).toEqual(["GA", "JD"]);
});

test("a stroke from another side is one row of the file changed", () => {
  turnTo("back");
  paint([[0, 1]], true);
  expect(asFiled().slices![0]).toEqual({ name: "far", frames: [["GHI", "JKX"]] });
  turnTo("top");
  paint([[1, 1]], true);
  expect(asFiled().frames[0]).toEqual(["AXC", "DEF"]);
  const now = toJson(asFiled()).split("\n");
  const was = BOX.split("\n");
  expect(now.filter((row, i) => row !== was[i]).length).toBe(2);
});

test("undone from another side than it was drawn from, it is the same step", () => {
  turnTo("top");
  paint([[1, 1]], true);
  turnTo("left");
  undoEdit();
  expect([editor.side, toJson(asFiled())]).toEqual(["left", BOX]);
  redoEdit();
  expect([editor.side, asFiled().frames[0]]).toEqual(["left", ["AXC", "DEF"]]);
});

test("a copy from disk is taken in as it is looked at", () => {
  turnTo("right");
  const theirs = stacked(box(), "down");
  adoptFromDisk(theirs);
  expect([editor.side, editor.dirty]).toEqual(["right", false]);
  expect(toJson(asFiled())).toBe(toJson(theirs));
  undoEdit();
  expect(toJson(asFiled())).toBe(BOX);
});

test("the file is cut another way only when told, and that is an edit", () => {
  cutFileFrom("top");
  expect([editor.side, editor.dirty, history.undo]).toEqual(["front", true, 1]);
  expect(editor.status).toContain("without their names");
  expect(asFiled().stack).toBe("down");
  expect(asFiled().frames[0]).toEqual(["GHI", "ABC"]);
  undoEdit();
  expect(toJson(asFiled())).toBe(BOX);
});

test("a grid said to be another side turns the thing, and undone it is that side again", () => {
  stackSlices("top");
  expect(editor.side).toBe("top");
  expect(asFiled()).toMatchObject({ stack: "down", frames: [["ABC", "DEF"]] });
  turnTo("front");
  undoEdit();
  expect([editor.side, toJson(asFiled())]).toEqual(["front", BOX]);
});

test("a size waits for the side the file is cut from; a layer is named from any", () => {
  turnTo("top");
  expect(addLevel("far", 2, 2)).toBe(null);
  expect(toJson(asFiled())).toBe(BOX);
  renameLayer(1, "roof");
  expect([editor.side, asFiled().slices![0].name]).toEqual(["top", "roof"]);
});

test("its front taken out from the back leaves the far side, the right way round", () => {
  turnTo("back");
  removeLayer(0);
  expect([editor.side, editor.sprite.frames[0]]).toEqual(["front", ["GHI", "JKL"]]);
  expect(asFiled().slices).toBeUndefined();
});

test("a file opened again is looked at from the side it was left at", async () => {
  turnTo("top");
  await sleep(30);
  expect(Object.values(JSON.parse(localStorage.getItem("sprite-editor:sides")!))).toEqual(["top"]);
  loadSprite(box(), "other.json");
  await sleep(30);
  expect(editor.side).toBe("front");
  loadSprite(box(), "box.json");
  await sleep(30);
  expect([editor.side, editor.dirty]).toEqual(["top", false]);
  turnTo("front");
  await sleep(30);
  expect(keptSides.recall("/box.json")).toBe(null);
});

test("marks kept by the way of the slices are read as from its side", () => {
  const cells = [{ slice: 0, x: 1, y: 1 }];
  localStorage.setItem("sprite-editor:marks", JSON.stringify({ a: [{ way: "down", cells }] }));
  expect(keptMarks.recall("a")).toEqual([{ side: "top", cells }]);
  expect(fromJson(BOX)).toHaveProperty("sprite");
});

const end = (name: string) =>
  host.querySelector(`[aria-label="Sides"] [aria-label="${name}"]`) as HTMLButtonElement;
const turned = () => host.querySelector('[data-testid="turned"]');
const point = (el: Element, type: string, x: number, y: number) => {
  const r = el.getBoundingClientRect();
  el.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      button: 0,
      buttons: 1,
      clientX: r.left + r.width / 2 + x,
      clientY: r.top + r.height / 2 + y,
    }),
  );
};
const key = (k: string) =>
  window.dispatchEvent(
    new KeyboardEvent("keydown", { key: k, shiftKey: k === k.toUpperCase(), bubbles: true }),
  );

test("an end of an axis turns it there, the one toward you to its opposite", async () => {
  end("Top").click();
  await sleep(60);
  expect(editor.side).toBe("top");
  expect(turned(), "on its way").toBeTruthy();
  await sleep(700);
  expect(turned(), "and there").toBe(null);
  expect(end("Top").getAttribute("aria-pressed")).toBe("true");
  end("Top").click();
  expect(editor.side).toBe("bottom");
  key("T");
  key("T");
  expect(editor.side).toBe("bottom");
});

test("pressed on its way it is there at once, and the press draws on what is seen", async () => {
  editor.tool = "pencil";
  face("right");
  await sleep(40);
  const canvas = host.querySelector('[data-testid="canvas"]')!;
  point(canvas, "pointerdown", -4, -4);
  point(canvas, "pointerup", -4, -4);
  await sleep(30);
  expect(turned()).toBe(null);
  expect(history.undo).toBe(1);
  expect(asFiled().frames[0][0]).toBe("ABX");
});

test("dragged, it is only looked at; a side or Escape is back to drawing", async () => {
  const ends = host.querySelector('[aria-label="Sides"]')!;
  point(ends, "pointerdown", 20, 20);
  point(ends, "pointermove", 60, 40);
  point(ends, "pointerup", 60, 40);
  await sleep(40);
  expect(isTurned()).toBe(true);
  const { yaw } = space.view!;
  expect(yaw).toBeGreaterThan(0.3);
  expect(host.querySelectorAll('[data-testid="slice-plane"]').length).toBe(1);

  point(turned()!, "pointerdown", 0, 0);
  point(turned()!, "pointermove", 50, 0);
  point(turned()!, "pointerup", 50, 0);
  await sleep(40);
  expect(space.view!.yaw).toBeGreaterThan(yaw);
  expect(history.undo, "nothing is drawn").toBe(0);

  const before = [viewport.zoom, space.view!.scale];
  const middle = turned()!.getBoundingClientRect();
  turned()!.dispatchEvent(
    new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      ctrlKey: true,
      deltaY: 30,
      clientX: middle.left + middle.width / 2,
      clientY: middle.top + middle.height / 2,
    }),
  );
  expect(space.view!.scale).toBeLessThan(before[1]);
  expect(viewport.zoom, "the zoom it is drawn on at is another").toBe(before[0]);

  key("x");
  await sleep(40);
  expect(host.querySelectorAll('[data-testid="mirror-plane"]').length).toBe(1);
  key("Escape");
  await sleep(700);
  expect([isTurned(), editor.side, turned()]).toEqual([false, "front", null]);
});

test("let go near a side, it turns square on to that and is drawn on there", async () => {
  const ends = host.querySelector('[aria-label="Sides"]')!;
  const marked = () => host.querySelector('[data-testid="side"]')!.textContent;
  point(ends, "pointerdown", 0, 20);
  point(ends, "pointermove", 70, 20);
  await sleep(20);
  expect(marked(), "halfway to the right").toBe("3D");
  point(ends, "pointermove", 122, 26);
  await sleep(20);
  expect([marked(), isTurned(), editor.side]).toEqual(["Right", true, "front"]);
  point(ends, "pointerup", 122, 26);
  await sleep(700);
  expect([turned(), editor.side, marked()]).toEqual([null, "right", "Right"]);

  point(ends, "pointerdown", 0, 0);
  point(ends, "pointermove", 0, 120);
  point(ends, "pointerup", 0, 120);
  await sleep(700);
  expect([turned(), editor.side], "over its top, from its right").toEqual([null, "top"]);

  point(ends, "pointerdown", 0, 0);
  point(ends, "pointermove", 8, -8);
  point(ends, "pointerup", 8, -8);
  await sleep(700);
  expect([turned(), editor.side], "a nudge springs back").toEqual([null, "top"]);
  expect([editor.dirty, history.undo]).toEqual([false, 0]);
});

/** Looked at from `yaw`, `pitch`, large enough to press a cell. */
async function lookFrom(yaw: number, pitch: number) {
  turnBy(0, 0, { yaw, pitch, scale: 40, tx: 0, ty: 0 });
  await sleep(30);
}
/** Where the browser has the middle of the stage's cell `x`, `y`, by the marks that lie on it. */
function middleOf(x: number, y: number) {
  const on = host.querySelector<SVGSVGElement>("svg.marks")!.getScreenCTM()!;
  return new DOMPoint(x + 0.5, y + 0.5).matrixTransform(on);
}
const press = (at: { x: number; y: number }, to = at) => {
  const pane = host.querySelector('[aria-label="Sprite canvas"]')!;
  const r = pane.getBoundingClientRect();
  const off = (p: { x: number; y: number }) =>
    [p.x - r.left - r.width / 2, p.y - r.top - r.height / 2] as const;
  point(pane, "pointerdown", ...off(at));
  point(pane, "pointermove", ...off(to));
  point(pane, "pointerup", ...off(to));
};

test("each step of a turn is drawn at once, and the voxels are read once for all of them", () => {
  turnBy(60, 40, viewNow());
  flushSync();
  const from = viewNow();
  const voxels = voxelsNow();
  const canvas = host.querySelector<HTMLCanvasElement>(".turned canvas")!;
  const pictures = new Set([canvas.toDataURL()]);
  for (let i = 1; i <= 5; i++) {
    turnBy(i * 12, 0, from);
    flushSync();
    pictures.add(canvas.toDataURL());
    expect(voxelsNow()).toBe(voxels);
  }
  expect(pictures.size).toBe(6);
});

test("cut open in 3D, the cell pressed is the one drawn, from any angle", async () => {
  editor.tool = "pencil";
  space.cut = true;
  for (const [side, yaw, pitch] of [
    ["front", 0.6, 0.45],
    ["front", Math.PI - 0.7, -0.4],
    ["top", 0.5, 0.8],
    ["bottom", -0.5, -0.7],
    ["right", 0.9, 0.3],
    ["left", -2, 0.5],
    ["back", 2.6, 0.6],
  ] as const) {
    turnTo(side);
    await lookFrom(yaw, pitch);
    const { w, h } = editor.sprite;
    for (const [x, y] of [
      [0, 0],
      [w - 1, h - 1],
    ]) {
      press(middleOf(x, y));
      await sleep(10);
      const rows = editor.sprite.frames[0];
      expect(rows[y][x], `${side} ${x},${y}`).toBe("X");
      expect(rows.join("").match(/X/g)!.length, side).toBe(1);
      undoEdit();
    }
  }
  expect([toJson(asFiled()), isTurned()]).toEqual([BOX, true]);
});

test("stepping to another slice in 3D cuts the sprite there; a press beside the cut turns it", async () => {
  const ways = '[aria-label="Cross-section"]';
  const off = () => host.querySelector<HTMLButtonElement>(`${ways} [aria-label="Off"]`)!;
  const cut = () => host.querySelector(`${ways} [aria-pressed="true"]`)?.ariaLabel;
  expect(off().disabled, "nothing to cut square on").toBe(true);
  await lookFrom(0.6, 0.45);
  expect([off().disabled, cut()]).toEqual([false, "Off"]);
  const either = host.querySelector<HTMLButtonElement>('[aria-label="Layers either side"]')!;
  expect([either.disabled, either.ariaPressed], "they show square on alone").toEqual([
    true,
    "false",
  ]);
  key(">");
  await sleep(30);
  expect([cut(), editor.path]).toEqual(["Front", ["#1"]]);

  const { yaw } = space.view!;
  const beside = middleOf(5, 5);
  press(beside, { x: beside.x + 40, y: beside.y });
  await sleep(30);
  expect(space.view!.yaw).toBeGreaterThan(yaw + 0.4);
  expect(history.undo).toBe(0);

  await lookFrom(Math.PI / 2 - 0.05, 0.02);
  press(middleOf(1, 1));
  await sleep(30);
  expect(history.undo, "edge on there is nothing to press").toBe(0);

  await lookFrom(0.6, 0.45);
  off().click();
  await sleep(30);
  press(middleOf(1, 1));
  expect(history.undo, "whole, it is only turned").toBe(0);
});

test("the slice's outline is dragged to cut at another", async () => {
  for (const side of ["front", "back"] as const) {
    turnTo(side);
    selectNode([]);
    await lookFrom(side === "front" ? 0.8 : Math.PI + 0.8, 0.4);
    const hold = host.querySelector('[data-testid="slice-hold"]')!;
    const before = hold.getBoundingClientRect();
    selectNode(["#1"]);
    await sleep(30);
    const after = hold.getBoundingClientRect();
    selectNode([]);
    await sleep(30);
    point(hold, "pointerdown", 0, 0);
    const r = hold.getBoundingClientRect();
    expect(r.left).toBeCloseTo(before.left);
    point(hold, "pointermove", after.left - before.left, after.top - before.top);
    point(hold, "pointerup", 0, 0);
    expect(editor.path, side).toEqual(["#1"]);
    expect(space.cut).toBe(true);
  }
});

test("Escape lets go of what is selected on the cut before it leaves 3D", async () => {
  space.cut = true;
  await lookFrom(0.6, 0.45);
  selectBox({ x: 0, y: 0 }, { x: 1, y: 1 });
  key("Escape");
  expect([hasSelection(), isTurned()]).toEqual([false, true]);
  key("Escape");
  await sleep(700);
  expect(isTurned()).toBe(false);
});

test("a flat sprite has no axes until a slice is added", async () => {
  const { slices: _, ...flat } = box();
  loadSprite(flat, "flat.json");
  await sleep(30);
  expect(end("Front")).toBe(null);
  selectNode([]);
  (await import("../lib/editor.svelte")).addLayer();
  await sleep(30);
  expect(end("Front").getAttribute("aria-pressed")).toBe("true");
});
