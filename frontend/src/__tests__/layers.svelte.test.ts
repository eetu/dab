// The list of layers in the side panel: the file's own, in its order, from whichever side the sprite
// is looked at, put in another order by hand; and the rows and columns of them all.
import { type SpriteFile, toJson } from "dab-core";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, expect, onTestFinished, test } from "vitest";

import App from "../App.svelte";
import {
  addLayer,
  addLineAt,
  asFiled,
  beginTurn,
  cancelTurn,
  editor,
  gridName,
  history,
  loadSprite,
  marks,
  marksHere,
  markSpot,
  moveLayer,
  padNode,
  redoEdit,
  removeLayer,
  removeLineAt,
  renameLayer,
  resetMarks,
  selectNode,
  setTurn,
  turning,
  turnTo,
  undoEdit,
} from "../lib/editor.svelte";
import { closeMenu, menu } from "../lib/menu.svelte";
import { panels } from "../lib/panels.svelte";
import { endLook, face } from "../lib/space.svelte";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Three across, two high and three deep, a letter to every cell. */
const box = (): SpriteFile => ({
  name: "box",
  w: 3,
  h: 2,
  palette: Object.fromEntries([..."ABCDEFGHIJKLMNOPQR"].map((ch, i) => [ch, `#10${i + 10}20`])),
  front: "face",
  frames: [["ABC", "DEF"]],
  slices: [{ frames: [["GHI", "JKL"]] }, { name: "far", frames: [["MNO", "PQR"]] }],
});
const BOX = toJson(box());

let host: HTMLElement;
let app: Record<string, unknown>;
beforeEach(async () => {
  for (const key of Object.keys(localStorage))
    if (/:(marks|mirrors|sides)$/.test(key)) localStorage.removeItem(key);
  panels.folded.slices = false;
  host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.append(host);
  app = mount(App, { target: host });
  await sleep(30);
  loadSprite(box(), "box.json");
  await sleep(100);
});
afterEach(async () => {
  closeMenu();
  endLook();
  resetMarks();
  await unmount(app);
  host.remove();
});

const rows = () => [...host.querySelectorAll<HTMLElement>(".tree li.layer")];
/** What a row says, its end of the file with it. */
const said = () => {
  flushSync();
  return rows().map((li) => li.querySelector(".pick")!.textContent!.replace(/\s+/g, " ").trim());
};
const lit = () => {
  flushSync();
  return rows().findIndex((li) => li.classList.contains("on"));
};
/** The first letter of each layer of the file. */
const order = () => [asFiled(), ...(asFiled().slices ?? [])].map((s) => s.frames[0][0][0]).join("");
const SIDES = ["front", "back", "top", "bottom", "right", "left"] as const;

/** Row `from` dropped on the upper or the lower half of row `to`, as the browser does it. */
async function drag(from: number, to: number, half: "upper" | "lower") {
  const target = rows()[to];
  const b = target.getBoundingClientRect();
  const at = { clientX: b.left + 20, clientY: b.top + b.height * (half === "upper" ? 0.25 : 0.75) };
  const opts = { bubbles: true, dataTransfer: new DataTransfer(), ...at };
  rows()[from].dispatchEvent(new DragEvent("dragstart", opts));
  target.dispatchEvent(new DragEvent("dragover", opts));
  await sleep(20);
  target.dispatchEvent(new DragEvent("drop", opts));
  await sleep(40);
}

test("the list is the file's layers, the same from every side", () => {
  const had = ["face 0 front", "Layer 1", "far 2 back"];
  expect(said()).toEqual(had);
  for (const side of SIDES) {
    turnTo(side);
    expect(said(), side).toEqual(had);
  }
});

test("the layer in hand is lit from its own side and from behind, and none from across", () => {
  selectNode(["#2"]);
  expect(lit()).toBe(2);
  turnTo("back");
  selectNode([]);
  expect(lit(), "the back one is the last").toBe(2);
  turnTo("top");
  expect(lit()).toBe(-1);
});

test("a layer picked from across turns to the side the file has it from", async () => {
  face("top");
  await sleep(30);
  rows()[1].querySelector<HTMLButtonElement>(".pick")!.click();
  await sleep(30);
  expect([editor.side, editor.path, lit()]).toEqual(["front", ["#1"], 1]);
  expect(toJson(asFiled())).toBe(BOX);
});

test("layers are dragged into another order, in one step to undo", async () => {
  selectNode([]);
  await drag(0, 2, "lower");
  expect([order(), lit(), history.undo]).toEqual(["GMA", 2, 1]);
  expect([asFiled().front, asFiled().slices!.map((s) => s.name)]).toEqual([
    undefined,
    ["far", "face"],
  ]);
  undoEdit();
  expect(toJson(asFiled())).toBe(BOX);
  redoEdit();
  expect(order()).toBe("GMA");
  await drag(2, 0, "upper");
  expect(toJson(asFiled())).toBe(BOX);
  await drag(1, 1, "lower");
  expect([toJson(asFiled()), history.undo], "on itself it is no edit").toEqual([BOX, 2]);
});

test("whichever side is looked at, it is the file's layers that are changed", () => {
  for (const side of SIDES) {
    loadSprite(box(), "box.json");
    turnTo(side);
    moveLayer(2, 0);
    expect([editor.side, order()], side).toEqual([side, "MAG"]);
    renameLayer(2, "");
    addLayer(0, true);
    expect(order(), side).toBe("M.AG");
    removeLayer(0);
    removeLayer(0);
    expect([order(), asFiled().front], side).toEqual(["AG", "face"]);
    for (let i = 0; i < 4; i++) undoEdit();
    expect(toJson(asFiled()), side).toBe(BOX);
  }
});

test("the front is a layer like the rest: its menu names it, adds beside it and takes it out", () => {
  rows()[0].dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  flushSync();
  const item = (label: string) =>
    menu.items.find(
      (i): i is Extract<typeof i, { label: string }> => i.kind !== "separator" && i.label === label,
    )!;
  expect([menu.title, item("Move up").disabled, item("Remove").disabled]).toEqual([
    "Layer 0 face",
    true,
    false,
  ]);
  item("Add an empty layer in front").run();
  expect([order(), editor.path, lit()]).toEqual([".AGM", [], 0]);
  undoEdit();
  item("Remove").run();
  expect([order(), asFiled().front, lit()]).toEqual(["GM", undefined, 0]);
  undoEdit();
  expect(toJson(asFiled())).toBe(BOX);
});

test("a row and a column go in and out of every layer", () => {
  selectNode(["#1"]);
  addLineAt("row", 1);
  addLineAt("column", 0, 2);
  expect([asFiled().w, asFiled().h, editor.path]).toEqual([4, 3, ["#1"]]);
  expect([asFiled(), ...asFiled().slices!].map((s) => s.frames[0])).toEqual([
    ["CABC", "....", "FDEF"],
    ["IGHI", "....", "LJKL"],
    ["OMNO", "....", "RPQR"],
  ]);
  removeLineAt("column", 0);
  removeLineAt("row", 1);
  expect(toJson(asFiled())).toBe(BOX);
});

test("the canvas shows what the menu would do to a row or a column before it does", async () => {
  editor.neighbours = false;
  onTestFinished(() => void (editor.neighbours = true));
  const canvas = host.querySelector<HTMLCanvasElement>('[data-testid="canvas"]')!;
  const stage = canvas.parentElement!;
  /** The green of each cell, by which the letters differ, and -1 for an empty one. */
  const cells = () => {
    flushSync();
    const { width: w, height: h } = canvas;
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, w, h);
    return Array.from({ length: h }, (_, y) =>
      Array.from({ length: w }, (_, x) => {
        const i = (y * w + x) * 4;
        return data[i + 3] ? data[i + 1] : -1;
      }),
    );
  };
  const corner = () => {
    const { left, top } = canvas.getBoundingClientRect();
    return [Math.round(left), Math.round(top)];
  };
  const lines = () =>
    [...stage.querySelectorAll<HTMLElement>(".line")].map((el) => {
      const at = (v: string) => Math.round(Number.parseFloat(v) / cell);
      const { left, top, width, height } = el.style;
      const kind = ["new", "gone"].find((k) => el.classList.contains(k)) ?? "";
      return [kind, at(left), at(top), at(width), at(height)];
    });
  const box = canvas.getBoundingClientRect();
  const cell = box.width / 3;
  canvas.dispatchEvent(
    new MouseEvent("contextmenu", {
      ...{ bubbles: true, cancelable: true },
      ...{ clientX: box.left + cell * 1.5, clientY: box.top + cell * 1.5 },
    }),
  );
  const item = (label: string) =>
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((el) =>
      el.textContent!.includes(label),
    )!;
  flushSync();
  const was = cells();
  expect(lines()).toEqual([]);
  item("Rows and columns").click();
  await sleep(30);

  const point = (label: string) =>
    item(label).dispatchEvent(new PointerEvent("pointerenter", { bubbles: true }));
  const [top, low] = was;
  const at = corner();
  const none = [-1, -1, -1];
  point("Insert row above");
  expect([cells(), lines()]).toEqual([
    [top, none, low],
    [
      ["", 0, 2, 3, 1],
      ["new", 0, 1, 3, 1],
    ],
  ]);
  point("Insert row below");
  expect([cells(), lines()[0]]).toEqual([
    [top, low, none],
    ["", 0, 1, 3, 1],
  ]);
  expect(corner(), "the rest stays where it is").toEqual(at);
  point("Duplicate row");
  expect(cells()).toEqual([top, low, low]);
  point("Insert column left");
  expect([cells(), lines()[1]]).toEqual([
    was.map(([a, b, c]) => [a, -1, b, c]),
    ["new", 1, 0, 1, 2],
  ]);
  point("Remove column");
  expect([cells(), lines()]).toEqual([was, [["gone", 1, 0, 1, 2]]]);

  point("Insert row above");
  closeMenu();
  expect([cells(), lines(), history.undo]).toEqual([was, [], 0]);
});

test("seen from the top a row is a layer, put in without a name and taken out with its own", () => {
  turnTo("top");
  // The nearest the eye has the back of the thing at the top of the grid.
  addLineAt("row", 1);
  expect(order()).toBe("AG.M");
  expect([asFiled().front, asFiled().slices!.map((s) => s.name)]).toEqual([
    "face",
    [undefined, undefined, "far"],
  ]);
  removeLineAt("row", 0);
  expect([order(), asFiled().slices!.some((s) => s.name)]).toEqual(["AG.", false]);
  undoEdit();
  undoEdit();
  expect(toJson(asFiled())).toBe(BOX);
  redoEdit();
  expect(asFiled().slices![2].name).toBe("far");
});

test("marks stay on what they are on as lines and layers come and go", () => {
  const at = () => {
    const [{ side, cells }] = marks.list;
    return [side, cells[0]];
  };
  markSpot({ x: 1, y: 1 });
  addLineAt("row", 0);
  addLineAt("column", 2);
  expect(at()).toEqual(["front", { slice: 0, x: 1, y: 2 }]);
  undoEdit();
  undoEdit();
  addLayer(-1, true);
  expect(at()).toEqual(["front", { slice: 1, x: 1, y: 1 }]);
  moveLayer(1, 3);
  expect(at()).toEqual(["front", { slice: 3, x: 1, y: 1 }]);
  turnTo("top");
  undoEdit();
  undoEdit();
  expect(at()).toEqual(["front", { slice: 0, x: 1, y: 1 }]);
});

test("the only layer stays, and a flat sprite has no list of them", () => {
  const { front: _, slices: __, ...flat } = box();
  loadSprite(flat, "flat.json");
  expect(said()).toEqual([]);
  removeLayer(0);
  expect(history.undo).toBe(0);
  addLayer();
  expect([said().length, order(), lit()]).toEqual([2, "AA", 1]);
});

test("the sprite's picture is of all its layers, though the front one is empty", async () => {
  const empty = ["...", "..."];
  const behind = ["A..", "..."];
  loadSprite(
    { ...box(), frames: [empty], slices: [{ frames: [behind] }, { frames: [["BBB", "..."]] }] },
    "hollow.json",
  );
  await sleep(40);
  const canvas = host.querySelector<HTMLCanvasElement>(".tree li canvas")!;
  const [a, b, , d] = canvas
    .getContext("2d")!
    .getImageData(0, 0, 3, 2)
    .data.reduce<number[][]>(
      (px, v, i) => (i % 4 ? px[px.length - 1].push(v) : px.push([v]), px),
      [],
    );
  expect([a, b, d]).toEqual([
    [16, 16, 32, 255],
    [16, 17, 32, 255],
    [0, 0, 0, 0],
  ]);
});

test("a layer is called one wherever it is named, and the palette is the sprite's", () => {
  selectNode(["#2"]);
  flushSync();
  expect(gridName()).toBe("layer 2");
  expect(host.textContent).not.toContain("#2");
  turnTo("top");
  expect(gridName()).toBe("section 0");
});

test("while a turn is on, the layers wait for it, and so does the whole list", () => {
  beginTurn(true);
  setTurn(90);
  moveLayer(0, 2);
  turnTo("top");
  expect([editor.side, history.undo, editor.status]).toEqual([
    "front",
    0,
    "apply or cancel the rotation first",
  ]);
  flushSync();
  expect(host.querySelector(".tree")!.hasAttribute("inert")).toBe(true);
  cancelTurn();
  expect([turning.on, toJson(asFiled())]).toEqual([false, BOX]);
  flushSync();
  expect(host.querySelector(".tree")!.hasAttribute("inert")).toBe(false);
  moveLayer(0, 2);
  expect(order()).toBe("GMA");
});

test("from across the layers, each keeps its name as the canvas grows, shrinks or has a line more", () => {
  const names = () => [asFiled().front, ...asFiled().slices!.map((l) => l.name)];
  turnTo("top");
  // The last row of the top is the front of the thing.
  padNode([], 0, 0, 0, 1);
  expect([order(), names()]).toEqual([".AGM", [undefined, "face", undefined, "far"]]);
  addLineAt("column", 1);
  expect(names()).toEqual([undefined, "face", undefined, "far"]);
  padNode([], 0, -1, 0, -1);
  expect([order(), names()]).toEqual(["AG", ["face", undefined]]);
  for (let i = 0; i < 3; i++) undoEdit();
  expect(toJson(asFiled())).toBe(BOX);
});

test("a mark on a layer taken out is on it again once that is undone", () => {
  selectNode(["#1"]);
  markSpot({ x: 0, y: 0 });
  turnTo("top");
  const at = () => marksHere()[0].cells;
  const had = at();
  removeLayer(1);
  undoEdit();
  expect(at()).toEqual(had);
});

test("what the view is called turns the sprite; the way its layers go does not", () => {
  const pick = (label: string) => {
    const it = menu.items.find((i) => "label" in i && i.label === label);
    if (!it || !("run" in it)) throw new Error(`no ${label}`);
    return it;
  };
  const open = () =>
    host
      .querySelector(".tree li")!
      .dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  open();
  expect(pick("Layer direction…").hint).toBe("front to back");
  pick("Layer direction…").run();
  expect([menu.title, pick("Front to back").disabled]).toEqual(["Layers go", true]);
  pick("Top to bottom").run();
  expect([editor.sprite.frames[0], asFiled().stack, asFiled().frames[0]]).toEqual([
    ["ABC", "DEF"],
    "down",
    ["MNO", "GHI", "ABC"],
  ]);
  undoEdit();
  open();
  pick("Set this view as…").run();
  pick("Top").run();
  expect([editor.side, editor.sprite.frames[0], editor.status]).toEqual([
    "top",
    ["ABC", "DEF"],
    "this view is the top now",
  ]);
});

test("pointing at a greyed item, the canvas shows nothing of the one before it", async () => {
  loadSprite({ ...box(), h: 1, frames: [["ABC"]], slices: [{ frames: [["GHI"]] }] }, "low.json");
  await sleep(60);
  const canvas = host.querySelector("[data-testid=canvas]")!;
  const b = canvas.getBoundingClientRect();
  const at = { clientX: b.left + 4, clientY: b.top + 4, bubbles: true, cancelable: true };
  canvas.dispatchEvent(new MouseEvent("contextmenu", at));
  await sleep(20);
  const rowsAndColumns = menu.items.find((i) => "label" in i && /^Rows and/.test(i.label));
  if (rowsAndColumns && "run" in rowsAndColumns) rowsAndColumns.run();
  await sleep(20);
  const items = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  const item = (label: string) => items.find((el) => el.textContent!.trim().startsWith(label))!;
  item("Duplicate row").dispatchEvent(new PointerEvent("pointerenter"));
  await sleep(20);
  expect(host.querySelectorAll(".line").length).toBe(2);
  expect(item("Remove row").disabled).toBe(true);
  item("Duplicate row").dispatchEvent(new PointerEvent("pointerleave"));
  await sleep(20);
  expect(host.querySelectorAll(".line").length).toBe(0);
});
