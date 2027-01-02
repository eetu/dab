// What is in hand over the canvas: two colours, a tool lent for as long as its key is held, and the
// pointer that says what a press would do.
import type { SpriteFile } from "dab-core";
import { mount, unmount } from "svelte";
import { beforeEach, expect, onTestFinished, test } from "vitest";

import App from "../App.svelte";
import { editor, loadSprite, removeColour, renameChar, selectNode } from "../lib/editor.svelte";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const SPRITE: SpriteFile = {
  name: "t",
  w: 6,
  h: 3,
  palette: { A: "#00ff00", B: "#0000ff" },
  frames: [["..B...", "..B...", "..B..."]],
  parts: [
    { name: "door", x: 0, y: 0, w: 2, h: 2, palette: { A: "#ff0000" }, frames: [["..", ".."]] },
  ],
};

let host: HTMLElement;
beforeEach(async () => {
  host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.appendChild(host);
  const app = mount(App, { target: host });
  onTestFinished(() => {
    unmount(app);
    host.remove();
  });
  await sleep(40);
  loadSprite(structuredClone(SPRITE), "t.json");
  editor.ink = "A";
  editor.tool = "pencil";
  await sleep(40);
});

const canvas = () => host.querySelector<HTMLElement>("[data-testid=canvas]")!;
async function send(type: string, x: number, y: number, mods: PointerEventInit = {}) {
  const r = canvas().getBoundingClientRect();
  canvas().dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      pointerId: 1,
      pointerType: "mouse",
      clientX: r.left + ((x + 0.5) / editor.sprite.w) * r.width,
      clientY: r.top + ((y + 0.5) / editor.sprite.h) * r.height,
      ...mods,
    }),
  );
  await sleep(10);
}
async function click(x: number, y: number, mods: PointerEventInit = {}) {
  await send("pointerdown", x, y, mods);
  await send("pointerup", x, y, mods);
}
const key = (type: "keydown" | "keyup", k: string, more: KeyboardEventInit = {}) =>
  window.dispatchEvent(
    new KeyboardEvent(type, { key: k, code: `Key${k.toUpperCase()}`, bubbles: true, ...more }),
  );
/** Long enough with a key down for it to count as held. */
const hold = () => sleep(220);
const row = (y: number) => editor.sprite.frames[0][y];
const swatch = (ch: string) => host.querySelector<HTMLElement>(`[data-swatch="${ch}"]`)!;

test("⌘ draws with the second colour, which is transparent until one is chosen", async () => {
  await click(2, 0, { metaKey: true });
  expect(row(0)).toBe("......");
  swatch("B").dispatchEvent(new MouseEvent("click", { bubbles: true, metaKey: true }));
  expect([editor.ink, editor.ink2]).toEqual(["A", "B"]);
  await click(5, 0, { metaKey: true });
  await click(4, 0);
  expect(row(0)).toBe("....AB");
});

test("a stroke keeps the colour it began with", async () => {
  editor.ink2 = "B";
  await send("pointerdown", 3, 1, { metaKey: true });
  await send("pointermove", 4, 1);
  await send("pointerup", 4, 1);
  expect(row(1)).toBe("..BBB.");
  await click(5, 1);
  expect(row(1)).toBe("..BBBA");
});

test("⌥⌘ picks the second colour from the canvas", async () => {
  await click(2, 1, { altKey: true, metaKey: true });
  expect([editor.ink, editor.ink2]).toEqual(["A", "B"]);
});

test("X swaps the two, and so does a click on them", async () => {
  editor.ink2 = "B";
  key("keydown", "x");
  expect([editor.ink, editor.ink2]).toEqual(["B", "A"]);
  host.querySelector<HTMLElement>(".inks")!.click();
  expect([editor.ink, editor.ink2]).toEqual(["A", "B"]);
});

test("the second colour follows its character, and is let go with it", () => {
  editor.ink2 = "B";
  renameChar("B", "C");
  expect(editor.ink2).toBe("C");
  removeColour("C");
  expect(editor.ink2).toBe(".");
  editor.ink2 = "A";
  selectNode(["door"]);
  expect(editor.ink2).toBe("A");
});

test("a tool's key held lends the tool, and tapped takes it up", async () => {
  key("keydown", "g");
  await click(0, 0);
  await hold();
  key("keyup", "g");
  expect(editor.tool).toBe("pencil");
  expect(row(0)).toBe("AAB...");

  key("keydown", "g");
  key("keyup", "g");
  expect(editor.tool).toBe("fill");
  // The keyboard repeats a held key.
  key("keydown", "b");
  key("keydown", "b", { repeat: true });
  await click(5, 0);
  await hold();
  key("keyup", "b");
  expect(editor.tool).toBe("fill");
});

test("a tap still down at the press after it takes the tool up", async () => {
  key("keydown", "g");
  await click(0, 0);
  key("keyup", "g");
  expect(editor.tool).toBe("fill");
});

test("a key let go in the middle of a stroke waits for its end", async () => {
  key("keydown", "r");
  await send("pointerdown", 3, 0);
  await send("pointermove", 5, 2);
  await hold();
  key("keyup", "r");
  expect(editor.tool).toBe("rect");
  await send("pointerup", 5, 2);
  expect(editor.tool).toBe("pencil");
  expect([row(0), row(1), row(2)]).toEqual(["..BAAA", "..BA.A", "..BAAA"]);
});

test("the pointer is the tool's, and says where a press does nothing", async () => {
  const pointer = () => getComputedStyle(canvas()).cursor;
  await send("pointermove", 4, 0);
  const pencil = pointer();
  expect(pencil).toContain("url(");
  editor.tool = "fill";
  await sleep(10);
  expect(pointer()).toContain("url(");
  expect(pointer()).not.toBe(pencil);
  editor.tool = "line";
  await sleep(10);
  expect(pointer()).toBe("crosshair");
  editor.tool = "move";
  await send("pointermove", 2, 0);
  expect(pointer()).toBe("move");
  await send("pointermove", 4, 0);
  expect(pointer()).toBe("default");
  editor.tool = "pencil";
  editor.hidden[""] = true;
  await sleep(10);
  expect(pointer()).toBe("not-allowed");
});
