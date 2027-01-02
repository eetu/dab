// Parts on a sprite in depth: put on the slice in hand, taken deeper with the keys, and left where
// they are as another slice is looked at and as the sprite is turned to be drawn on from another side.
import { type SpriteFile, toJson } from "dab-core";
import { mount, unmount } from "svelte";
import { afterEach, beforeEach, expect, onTestFinished, test } from "vitest";

import App from "../App.svelte";
import {
  addPart,
  asFiled,
  editor,
  history,
  isHidden,
  loadSprite,
  lookAtSlice,
  nudgePart,
  partBox,
  partFromSelection,
  placePart,
  selectBox,
  selectNode,
  setTool,
  sheet,
  stageSlice,
  turnTo,
  undoEdit,
} from "../lib/editor.svelte";
import { panels, setClear, setVoxelOrbit, toggleFold } from "../lib/panels.svelte";
import { endLook, hurry, lookAtWhole, space } from "../lib/space.svelte";
import { viewport } from "../lib/viewport.svelte";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Two across, one high and two deep, its front half red and its back half blue. */
const SEAT: SpriteFile = {
  ...{ name: "seat", w: 2, h: 1, palette: { R: "#ff0000", B: "#0000ff" } },
  frames: [["R."]],
  slices: [{ frames: [["BB"]] }],
};

/** Six across, four high and five deep, with a floor to every slice. */
const car = (): SpriteFile => {
  const rows = ["......", "......", "......", "GGGGGG"];
  return {
    ...{ name: "car", w: 6, h: 4, palette: { G: "#00ff00" }, frames: [rows] },
    slices: Array.from({ length: 4 }, () => ({ frames: [[...rows]] })),
  };
};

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
  sheet.byName = { seat: SEAT };
  loadSprite(car(), "car.json");
  editor.neighbours = false;
  await sleep(60);
});
afterEach(async () => {
  endLook();
  editor.neighbours = true;
  setTool("pencil");
  sheet.byName = {};
  await unmount(app);
  host.remove();
});

const pixel = (x: number, y: number) => {
  const canvas = host.querySelector('[data-testid="canvas"]') as HTMLCanvasElement;
  return [...canvas.getContext("2d")!.getImageData(x, y, 1, 1).data];
};
const [RED, BLUE, NONE] = [
  [255, 0, 0, 255],
  [0, 0, 255, 255],
  [0, 0, 0, 0],
];
const key = (k: string, more: KeyboardEventInit = {}) =>
  window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...more }));
const said = (group: string) =>
  host.querySelector(`[aria-label="${group}"] output`)?.textContent!.replace(/\s+/g, " ").trim();
const counted = () => said(host.querySelector('[data-testid="depth"]')!.ariaLabel!);
const seat = () => editor.sprite.parts![0];
/** The outline of the slice looked at, in the canvas's 3D or in the panel's. */
const cutIn = (where: "turned" | "voxels") =>
  host.querySelector(`[data-testid="${where}"] [data-testid="slice-hold"]`)!;
/** Dragged from there, `by` slices deeper. */
async function dragCut(where: "turned" | "voxels", by: number) {
  const n = stageSlice();
  const from = cutIn(where).getBoundingClientRect();
  lookAtSlice(n + 1);
  await sleep(40);
  const to = cutIn(where).getBoundingClientRect();
  lookAtSlice(n);
  await sleep(40);
  const point = (type: string, k: number) =>
    cutIn(where).dispatchEvent(
      new PointerEvent(type, {
        ...{ bubbles: true, button: 0, buttons: 1, pointerId: 1, isPrimary: true },
        clientX: 300 + k * (to.left - from.left),
        clientY: 300 + k * (to.top - from.top),
      }),
    );
  point("pointerdown", 0);
  point("pointermove", by);
  point("pointerup", by);
  await sleep(40);
}

test("a borrowed part begins on the slice in hand, and shows on those it takes", async () => {
  selectNode(["#1"]);
  expect(addPart({ use: "seat" })).toBe("seat");
  expect(seat()).toEqual({ name: "seat", x: 0, y: 0, z: 1, use: "seat" });
  const seen = [];
  for (const path of [[], ["#1"], ["#2"], ["#3"]]) {
    selectNode(path);
    await sleep(40);
    seen.push([pixel(0, 0), pixel(1, 0)]);
  }
  expect(seen).toEqual([
    [NONE, NONE],
    [RED, NONE],
    [BLUE, BLUE],
    [NONE, NONE],
  ]);
});

test("in hand, a part shows all its slices, on the one it begins on", async () => {
  selectNode(["#1"]);
  addPart({ use: "seat" });
  selectNode(["seat"]);
  await sleep(40);
  expect([pixel(0, 0), pixel(1, 0)]).toEqual([RED, BLUE]);
  expect([counted(), said("Part")]).toEqual(["1 / 4", "seat 1–2"]);
});

test("⌥↑ and ⌥↓ take the part in hand deeper and nearer, in one step to undo", async () => {
  addPart({ use: "seat" });
  selectNode(["seat"]);
  const before = history.undo;
  key("ArrowUp", { altKey: true });
  key("ArrowUp", { altKey: true });
  key("ArrowDown", { altKey: true });
  await sleep(40);
  expect([seat().z, said("Part"), history.undo - before]).toEqual([1, "seat 1–2", 1]);
  expect([counted(), seat().y], "the slice looked at stays").toEqual(["0 / 4", 0]);
  undoEdit();
  expect([seat().z ?? 0, editor.path]).toEqual([0, ["seat"]]);
  selectNode(["seat"]);
  placePart(["seat"], { z: 3 });
  await sleep(40);
  expect([counted(), said("Part")], "typed in, the same").toEqual(["0 / 4", "seat 3–4"]);
  undoEdit();

  selectNode(["#2"]);
  key("ArrowUp", { altKey: true });
  expect([editor.path, seat().z ?? 0], "with a slice in hand no part moves").toEqual([["#2"], 0]);
});

test("< and > look at another slice, the part in hand and where it was", async () => {
  selectNode(["#1"]);
  addPart({ use: "seat" });
  selectNode(["seat"]);
  const before = [history.undo, seat().z];
  const seen = [];
  for (const k of [">", ">", ">", ">", "<", "<", "<", "<", "<"]) {
    key(k);
    await sleep(30);
    seen.push(counted());
  }
  const all = [2, 3, 4, 4, 3, 2, 1, 0, 0].map((n) => `${n} / 4`);
  expect(seen).toEqual(all);
  expect([history.undo, seat().z, editor.path, said("Part")]).toEqual([
    ...before,
    ["seat"],
    "seat 1–2",
  ]);
  expect(pixel(0, 0), "off the slice, it is tinted as the slices on its side are").not.toEqual(RED);
  selectNode(["seat"]);
  await sleep(30);
  expect([counted(), pixel(0, 0)], "taken in hand anew, its own").toEqual(["1 / 4", RED]);
  key(">");
  key(">");
  selectNode([]);
  expect(editor.path).toEqual([]);
});

test("stepping from the front to the slices behind it moves nothing round the canvas", async () => {
  addPart({ use: "seat" });
  const where = () =>
    [".pane", ".timeline", ".depth"].map((q) => {
      const { top, height } = host.querySelector(q)!.getBoundingClientRect();
      return [q, top, height];
    });
  const tracks = () => [...host.querySelectorAll(".track .label")].map((el) => el.textContent);
  selectNode([]);
  await sleep(40);
  const front = [where(), tracks()];
  expect(tracks()).toEqual(["seat"]);
  key(">");
  await sleep(40);
  expect([editor.path, where(), tracks()]).toEqual([["#1"], ...front]);
});

test("a part of its own is drawn on where its grid is, and nowhere else", async () => {
  selectNode(["#1"]);
  expect(addPart({ w: 3, h: 2, name: "door" })).toBe("door");
  selectNode(["door"]);
  editor.ink = Object.keys(editor.sprite.palette)[0];
  await sleep(40);
  const press = async () => {
    const canvas = host.querySelector('[data-testid="canvas"]') as HTMLCanvasElement;
    const r = canvas.getBoundingClientRect();
    const opts = {
      ...{ bubbles: true, button: 0, buttons: 1, pointerId: 1, isPrimary: true },
      ...{ clientX: r.left + viewport.zoom * 0.5, clientY: r.top + viewport.zoom * 0.5 },
    };
    canvas.dispatchEvent(new PointerEvent("pointerdown", opts));
    canvas.dispatchEvent(new PointerEvent("pointerup", { ...opts, buttons: 0 }));
    await sleep(40);
  };
  const before = history.undo;
  key(">");
  await sleep(40);
  await press();
  expect([history.undo, editor.status]).toEqual([
    before,
    "door is on layer 1, and you are on layer 2: go there to draw on it",
  ]);
  key("<");
  await sleep(40);
  await press();
  expect(history.undo).toBe(before + 1);
});

test("in 3D the cut moves with a part in hand, and the part without the cut", async () => {
  selectNode(["#1"]);
  addPart({ use: "seat" });
  selectNode(["seat"]);
  lookAtWhole();
  hurry();
  await sleep(80);
  const corner = () => cutIn("turned").getBoundingClientRect().left;
  key("ArrowUp", { altKey: true });
  await sleep(40);
  expect([space.cut, seat().z, counted()]).toEqual([false, 2, "1 / 4"]);

  key(">");
  await sleep(40);
  expect([space.cut, counted()]).toEqual([true, "2 / 4"]);
  await dragCut("turned", 2);
  expect([counted(), editor.path, seat().z]).toEqual(["4 / 4", ["seat"], 2]);
  const at = corner();
  key("ArrowDown", { altKey: true });
  await sleep(40);
  expect([counted(), corner(), seat().z]).toEqual(["4 / 4", at, 1]);
  space.cut = false;
});

test("the canvas stays as it is, whatever is in hand above and below it", async () => {
  const many = Array.from({ length: 6 }, () => SEAT.frames[0]);
  sheet.byName = { seat: { ...SEAT, frames: many, animations: { a: [0], b: [1], c: [2] } } };
  selectNode(["#1"]);
  addPart({ use: "seat" });
  await sleep(60);
  const row = host.querySelector('[aria-label="Depth, marks and mirror"]')!;
  const laid = () => {
    const { top, height } = host.querySelector(".stage")!.getBoundingClientRect();
    return [top, height, row.getBoundingClientRect().height, viewport.zoom];
  };
  selectNode([]);
  await sleep(40);
  const before = laid();
  for (const path of [["seat"], ["#2"], []]) {
    selectNode(path);
    await sleep(40);
    expect(laid(), path.join() || "the sprite").toEqual(before);
  }
});

test("the layers are one row in the list, folded until they are asked for", async () => {
  const wasFolded = panels.folded.slices;
  if (!wasFolded) toggleFold("slices");
  onTestFinished(() => {
    if (panels.folded.slices !== wasFolded) toggleFold("slices");
  });
  await sleep(40);
  const rows = () =>
    [...host.querySelectorAll(".tree li .name")]
      .map((n) => n.textContent!.replace(/\s+/g, " ").trim())
      .filter((n) => /^(Layers|Layer \d)/.test(n));
  expect(rows()).toEqual(["Layers"]);
  lookAtSlice(2);
  await sleep(40);
  expect(rows()).toEqual(["Layers"]);
  toggleFold("slices");
  await sleep(40);
  expect(rows()).toEqual(["Layers", "Layer 0", "Layer 1", "Layer 2", "Layer 3", "Layer 4"]);
});

test("the cut is moved in the 3D panel with a part in hand", async () => {
  const folded = panels.folded.voxels;
  if (folded) toggleFold("voxels");
  onTestFinished(() => {
    if (folded) toggleFold("voxels");
  });
  selectNode(["#1"]);
  addPart({ use: "seat" });
  selectNode(["seat"]);
  setVoxelOrbit({ yaw: 0.6, pitch: 0.45 });
  await sleep(60);
  host
    .querySelector<HTMLButtonElement>('[aria-label="Cross-section"] [aria-label="Front"]')!
    .click();
  await sleep(40);
  expect([counted(), editor.path], "cut where the part begins").toEqual(["1 / 4", ["seat"]]);
  await dragCut("voxels", 2);
  expect([counted(), editor.path, seat().z]).toEqual(["3 / 4", ["seat"], 1]);
});

test("the sprite turns to every side with its parts, and the file stays as it is", async () => {
  selectNode(["#1"]);
  addPart({ use: "seat" });
  selectNode(["seat"]);
  const filed = toJson(asFiled());
  for (const side of ["top", "back", "right", "bottom", "left"] as const) {
    turnTo(side);
    expect([editor.side, editor.path, toJson(asFiled())], side).toEqual([side, ["seat"], filed]);
  }
  // From the left, its depth is across: two cells, the blue half the nearer to the back.
  const box = partBox(["seat"])!;
  expect([box.w, box.h, box.deep]).toEqual([2, 1, 2]);
  turnTo("front");
  expect([toJson(asFiled()), history.undo]).toEqual([filed, 1]);
});

test("from another side a part lands, and moves, where it is seen", () => {
  turnTo("back");
  selectNode(["#1"]);
  addPart({ use: "seat" });
  // The second slice from the back is the fourth from the front, and the seat is two deep. It stands
  // the way it was drawn, its red half to the front.
  expect(asFiled().parts).toEqual([{ name: "seat", x: 4, y: 0, z: 2, use: "seat" }]);
  selectNode(["seat"]);
  nudgePart(0, 0, 1);
  expect(asFiled().parts![0].z).toBe(1);
});

test("a part lifted out of a slice begins on that slice", () => {
  selectNode(["#2"]);
  selectBox({ x: 1, y: 3 }, { x: 2, y: 3 });
  expect(partFromSelection("mat", true)).toBe("mat");
  expect(seat()).toMatchObject({ name: "mat", x: 1, y: 3, z: 2, w: 2, h: 1, frames: [["GG"]] });
  expect(editor.sprite.slices![1].frames[0][3]).toBe("G..GGG");
  expect([editor.sprite.frames[0][3], editor.sprite.slices![0].frames[0][3]]).toEqual([
    "GGGGGG",
    "GGGGGG",
  ]);
});

test("a click with the Move tool takes the part that is on the slice", async () => {
  selectNode(["#1"]);
  addPart({ use: "seat" });
  setTool("move");
  const click = async () => {
    await sleep(40);
    const canvas = host.querySelector('[data-testid="canvas"]') as HTMLCanvasElement;
    const r = canvas.getBoundingClientRect();
    const opts = {
      ...{ bubbles: true, button: 0, buttons: 1, pointerId: 1, isPrimary: true },
      ...{ clientX: r.left + viewport.zoom * 0.5, clientY: r.top + viewport.zoom * 0.5 },
    };
    canvas.dispatchEvent(new PointerEvent("pointerdown", opts));
    window.dispatchEvent(new PointerEvent("pointerup", { ...opts, buttons: 0 }));
    await sleep(40);
  };
  selectNode(["#4"]);
  await click();
  expect(editor.path, "picked through the sprite").not.toEqual(["seat"]);
  selectNode(["#2"]);
  await click();
  expect([editor.path, counted()], "picked on the slice it was pressed on").toEqual([
    ["seat"],
    "2 / 4",
  ]);
});

test("hiding the sprite's own grid hides its slices, and leaves the parts", async () => {
  selectNode(["#1"]);
  addPart({ use: "seat" });
  editor.hidden = { "": true };
  await sleep(40);
  expect(isHidden(["#1"])).toBe(true);
  expect([pixel(0, 0), pixel(0, 3)]).toEqual([RED, NONE]);
});

test("turned in 3D, the part in hand has a box of its own", async () => {
  selectNode(["#1"]);
  addPart({ use: "seat" });
  selectNode(["seat"]);
  lookAtWhole();
  hurry();
  await sleep(80);
  expect(host.querySelector('[data-testid="selection-box"].part')).not.toBeNull();
});

test("in 3D the part in hand is seen through what is before it, and nothing else is", async () => {
  const wall = ["GGGGGG", "GGGGGG", "GGGGGG", "GGGGGG"];
  loadSprite({ ...car(), frames: [wall] }, "car.json");
  await sleep(60);
  selectNode(["#1"]);
  addPart({ use: "seat" });
  selectNode([]);
  lookAtWhole();
  hurry();
  await sleep(80);
  const picture = () => {
    const canvas = host.querySelector('[data-testid="turned"] canvas') as HTMLCanvasElement;
    return canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
  };
  const shut = picture();
  selectNode(["seat"]);
  await sleep(40);
  const through = picture();
  expect(through.length).toBe(shut.length);
  let tinted = 0;
  for (let i = 0; i < shut.length; i += 4) {
    if ([0, 1, 2].every((c) => shut[i + c] === through[i + c])) continue;
    tinted++;
    // Of the seat alone, but for a tint of the wall.
    expect(Math.max(through[i], through[i + 2])).toBeGreaterThan(90);
    expect(through[i + 1]).toBeCloseTo(shut[i + 1] * 0.2, -1);
  }
  expect(tinted).toBeGreaterThan(20);
  const slider = () => host.querySelector<HTMLInputElement>('[aria-label="Transparency"]');
  const slide = async (to: number) => {
    slider()!.value = String(to);
    slider()!.dispatchEvent(new Event("input", { bubbles: true }));
    await sleep(40);
  };
  const alike = (a: Uint8ClampedArray) => picture().every((c, i) => c === a[i]);
  expect(slider()!.value).toBe("80");
  onTestFinished(() => setClear(0.8));
  await slide(0);
  expect(alike(shut)).toBe(true);
  await slide(100);
  expect(alike(shut) || alike(through)).toBe(false);
  expect(JSON.parse(localStorage.getItem("dab.chrome")!).clear).toBe(1);
  selectNode([]);
  await sleep(40);
  expect(alike(shut)).toBe(true);
  expect(slider()).toBeNull();
});
