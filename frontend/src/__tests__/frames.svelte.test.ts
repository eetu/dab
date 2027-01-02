// The frame strip. Its one real failure mode is a stale thumbnail: the art is
// painted to a canvas, so nothing in the DOM says which frame — or which
// sprite — a thumbnail is actually showing. These read the pixels back.
import { nodeAt, type SpriteFile } from "dab-core";
import { mount, unmount } from "svelte";
import { describe, expect, onTestFinished, test } from "vitest";

import App from "../App.svelte";
import { editor, loadSprite, redoEdit, undoEdit } from "../lib/editor.svelte";
import { menu } from "../lib/menu.svelte";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const RED = {
  name: "red",
  w: 2,
  h: 2,
  palette: { A: "#ff0000" },
  frames: [
    ["A.", ".."],
    ["..", ".A"],
  ],
};
const BLUE = { name: "blue", w: 2, h: 2, palette: { B: "#0000ff" }, frames: [["BB", "BB"]] };

/** A pixel of the nth frame thumbnail, as `r,g,b,a`.
 *
 *  Selected from inside the strip rather than by position among all canvases:
 *  the app grew a preview canvas between the drawing surface and the strip, and
 *  a positional index quietly started reading the wrong one. */
function thumbPixel(host: HTMLElement, n: number, x: number, y: number) {
  const c = [...host.querySelectorAll(".timeline .frame canvas")][n] as HTMLCanvasElement;
  const g = c.getContext("2d")!;
  return [...g.getImageData(x, y, 1, 1).data];
}

test("each thumbnail shows its own frame, and follows a sprite change", async () => {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.appendChild(host);
  const app = mount(App, { target: host });
  await sleep(40);

  loadSprite(structuredClone(RED), "red.json");
  await sleep(60);
  // Frame 1 has its pixel top-left, frame 2 bottom-right — a shared painter
  // would show the same art in both.
  expect(thumbPixel(host, 0, 0, 0)).toEqual([255, 0, 0, 255]);
  expect(thumbPixel(host, 0, 1, 1)).toEqual([0, 0, 0, 0]);
  expect(thumbPixel(host, 1, 0, 0)).toEqual([0, 0, 0, 0]);
  expect(thumbPixel(host, 1, 1, 1)).toEqual([255, 0, 0, 255]);

  // Open a different sprite: the strip must repaint, not keep the old art.
  loadSprite(structuredClone(BLUE), "blue.json");
  await sleep(60);
  expect(editor.sprite.frames).toHaveLength(1);
  expect(thumbPixel(host, 0, 0, 0)).toEqual([0, 0, 255, 255]);

  unmount(app);
  host.remove();
});

test("drawing repaints the thumbnail of the frame being drawn on", async () => {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.appendChild(host);
  const app = mount(App, { target: host });
  loadSprite(structuredClone(BLUE), "blue.json");
  await sleep(60);
  expect(thumbPixel(host, 0, 0, 0)).toEqual([0, 0, 255, 255]);

  editor.tool = "eraser";
  const canvas = host.querySelector("[data-testid=canvas]")!;
  const r = canvas.getBoundingClientRect();
  const opts = {
    bubbles: true,
    pointerId: 1,
    pointerType: "mouse",
    clientX: r.left + r.width * 0.25,
    clientY: r.top + r.height * 0.25,
  };
  canvas.dispatchEvent(new PointerEvent("pointerdown", opts));
  canvas.dispatchEvent(new PointerEvent("pointerup", opts));
  await sleep(60);
  expect(thumbPixel(host, 0, 0, 0)).toEqual([0, 0, 0, 0]);

  unmount(app);
  host.remove();
});

test("the strip scrolls to keep the stepped-to frame in view", async () => {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.appendChild(host);
  const app = mount(App, { target: host });
  await sleep(40);
  const rows = ["....", "...."];
  loadSprite(
    {
      name: "long",
      w: 4,
      h: 2,
      palette: { A: "#ff0000" },
      frames: Array.from({ length: 24 }, () => rows),
    },
    "long.json",
  );
  await sleep(60);
  const strip = document.querySelector(".timeline") as HTMLElement;
  expect(strip.scrollWidth).toBeGreaterThan(strip.clientWidth); // it does overflow
  editor.frame = 23;
  await sleep(80);
  expect(strip.scrollLeft).toBeGreaterThan(0);
  editor.frame = 0;
  await sleep(80);
  expect(strip.scrollLeft).toBe(0);
  unmount(app);
  host.remove();
});

test("a thumbnail keeps its height when the art turns tall", async () => {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.appendChild(host);
  const app = mount(App, { target: host });
  await sleep(40);
  // Wide, like the car.
  loadSprite(
    {
      name: "wide",
      w: 24,
      h: 6,
      palette: { A: "#ff0000" },
      frames: [["A".repeat(24), ...Array(5).fill(".".repeat(24))]],
    },
    "wide.json",
  );
  await sleep(60);
  const thumb = () => host.querySelector(".timeline .frame canvas") as HTMLCanvasElement;
  const before = Math.round(thumb().getBoundingClientRect().height);
  // Rotate the whole thing a quarter. A whole-node turn never shrinks, so the
  // wide 24×6 becomes 24×24 with the tall art centred in it — and the thumb
  // must hold its box either way.
  const { beginTurn, setTurn, applyTurn } = await import("../lib/editor.svelte");
  beginTurn(true);
  setTurn(90);
  await sleep(40);
  applyTurn();
  await sleep(60);
  expect(editor.sprite.h).toBe(24);
  const after = Math.round(thumb().getBoundingClientRect().height);
  // The BOX is fixed; the art letterboxes inside it. It used to grow ~2.5×.
  expect(after).toBe(before);
  unmount(app);
  host.remove();
});

/** A body on one leg; the leg is a part with fewer frames of its own. */
const LEGGED = {
  name: "legged",
  w: 2,
  h: 2,
  palette: { A: "#ff0000" },
  frames: [
    ["AA", ".."],
    ["AA", ".."],
    ["AA", ".."],
  ],
  parts: [
    {
      name: "leg",
      x: 0,
      y: 1,
      w: 1,
      h: 1,
      palette: { L: "#0000ff" },
      frames: [["L"], ["L"]],
    },
  ],
};

test("the strip shows the whole subject, and each part has a row of what it shows", async () => {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.appendChild(host);
  const app = mount(App, { target: host });
  await sleep(40);
  loadSprite(structuredClone(LEGGED), "legged.json");
  await sleep(80);

  // The strip draws the leg under the body: the whole thing, not a body alone.
  expect(thumbPixel(host, 0, 0, 1)).toEqual([0, 0, 255, 255]);
  // A row of three cells for the leg; the third holds the leg's last frame.
  const cels = [...host.querySelectorAll(".timeline .cel")] as HTMLButtonElement[];
  expect(cels).toHaveLength(3);
  expect(cels[2].querySelector(".celno")?.textContent).toBe("2");

  // Clicking a cell is drawing that part, at the frame it shows there.
  cels[2].click();
  await sleep(40);
  expect(editor.path).toEqual(["leg"]);
  expect(editor.frame).toBe(1);
  unmount(app);
  host.remove();
});

describe("which frame a part shows, from its cell", () => {
  const leg = { ...LEGGED.parts[0], frames: [["L"], ["."], ["L"], ["."]] };
  const body = {
    ...LEGGED,
    frames: Array.from({ length: 4 }, () => ["AA", ".."]),
    animations: { walk: [0, 1, 2, 3], back: [3, 2, 1] },
  };
  let host: HTMLDivElement;
  let app: ReturnType<typeof mount>;

  async function open(part: object = leg, more: object = {}) {
    host = document.createElement("div");
    host.style.cssText = "position:fixed;inset:0";
    document.body.appendChild(host);
    app = mount(App, { target: host });
    onTestFinished(() => {
      void unmount(app);
      host.remove();
    });
    await sleep(40);
    loadSprite(structuredClone({ ...body, parts: [part], ...more }) as SpriteFile, "legged.json");
    await sleep(60);
  }
  const cels = () => [...host.querySelectorAll(".timeline .cel")] as HTMLButtonElement[];
  /** The frame each cell shows, from 1. */
  const shown = () => cels().map((c, i) => Number(c.querySelector(".celno")?.textContent ?? i + 1));
  const items = () => [...host.querySelectorAll(".menu button")] as HTMLButtonElement[];
  const item = (label: string) => items().find((b) => b.textContent?.includes(label));
  const runs = () => nodeAt(editor.sprite, ["leg"])?.animations;
  async function rightClick(at: number) {
    cels()[at].dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    await sleep(30);
  }
  /** Right-click the cell, and pick a frame of the part, from 1. */
  async function pick(at: number, own: number) {
    await rightClick(at);
    items()[0].click();
    await sleep(40);
    item(`Frame ${own}`)!.click();
    await sleep(40);
  }

  test("is a step of the animation selected, as one edit", async () => {
    await open({ ...leg, animations: { walk: [0, 1, 2, 3], turn: [1] } });
    editor.animation = "walk";
    await pick(2, 1);
    expect(shown()).toEqual([1, 2, 1, 4]);
    expect(runs()).toEqual({ walk: [0, 1, 0, 3], turn: [1] });
    expect(editor.path).toEqual([]);
    undoEdit();
    await sleep(40);
    expect(shown()).toEqual([1, 2, 3, 4]);
    redoEdit();
    await sleep(40);
    expect(shown()).toEqual([1, 2, 1, 4]);
  });

  test("goes by the step a frame is at, not by its place in the strip", async () => {
    await open({ ...leg, animations: { back: [0, 1, 2] } });
    editor.animation = "back";
    await pick(3, 4);
    expect(runs()).toEqual({ back: [3, 1, 2] });
  });

  test("changes no other cell where the part's run goes round, or it has none of its own", async () => {
    await open({ ...leg, animations: { walk: [0, 1] } });
    editor.animation = "walk";
    await sleep(40);
    expect(shown()).toEqual([1, 2, 1, 2]);
    await pick(3, 4);
    expect(shown()).toEqual([1, 2, 1, 4]);

    loadSprite(
      { ...body, parts: [{ ...leg, frames: [["L"], ["."]] }] } as SpriteFile,
      "short.json",
    );
    editor.animation = "walk";
    await sleep(60);
    expect(shown()).toEqual([1, 2, 2, 2]);
    await pick(3, 1);
    expect(shown()).toEqual([1, 2, 2, 1]);
    expect(runs()).toEqual({ walk: [0, 1, 1, 0] });
  });

  test("is held on every frame where there is no step to change, and let go again", async () => {
    await open();
    editor.animation = null;
    await rightClick(1);
    expect(items()[0].textContent).toContain("Hold one frame…");
    expect(items()[0].textContent).toContain("no animation selected");
    await pick(1, 3);
    expect(shown()).toEqual([3, 3, 3, 3]);
    expect(runs()).toBeUndefined();
    await rightClick(0);
    item("Stop holding")!.click();
    await sleep(40);
    expect(shown()).toEqual([1, 2, 3, 4]);
  });

  test("says why there is none, with the part's own verbs after it", async () => {
    await open();
    editor.animation = "back";
    await rightClick(0);
    expect(items()[0].textContent).toContain("not in back");
    expect(item("Rename…")).toBeTruthy();
    loadSprite({ ...body, parts: [{ ...leg, frames: [["L"]] }] } as SpriteFile, "still.json");
    await sleep(60);
    await rightClick(0);
    expect(items()[0].disabled).toBe(true);
  });

  test("the frames come with pictures, the one shown now in focus", async () => {
    await open();
    editor.animation = "walk";
    await rightClick(2);
    items()[0].click();
    await sleep(40);
    expect(menu.title).toBe("leg at frame 3 of walk");
    expect(items()).toHaveLength(4);
    expect(host.querySelectorAll(".menu canvas")).toHaveLength(4);
    expect(document.activeElement?.textContent).toContain("Frame 3");
    expect(document.activeElement?.textContent).toContain("shown now");
  });
});
