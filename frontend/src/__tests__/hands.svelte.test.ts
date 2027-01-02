// What is in hand over the canvas: two colours, a tool lent for as long as its key is held, and the
// pointer that says what a press would do.
import type { SpriteFile } from "dab-core";
import { mount, unmount } from "svelte";
import { beforeEach, expect, onTestFinished, test } from "vitest";

import App from "../App.svelte";
import {
  editor,
  loadSprite,
  removeColour,
  renameChar,
  selectNode,
  undoEdit,
} from "../lib/editor.svelte";
import { closeMenu, menu } from "../lib/menu.svelte";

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
  editor.brush = { pencil: 1, eraser: 1, line: 1 };
  editor.other = {};
  editor.pixelPerfect = editor.rightDraws = false;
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
const rows = () => [...editor.sprite.frames[0]];
/** A bare grid to draw on, 6 cells by 6. */
async function bare() {
  const frames = [Array.from({ length: 6 }, () => "......")];
  loadSprite(
    { name: "bare", w: 6, h: 6, palette: { A: "#00ff00", B: "#0000ff" }, frames },
    "b.json",
  );
  editor.ink = "A";
  await sleep(40);
}
async function drag(cells: [number, number][], mods: PointerEventInit = {}) {
  await send("pointerdown", ...cells[0], mods);
  for (const c of cells.slice(1)) await send("pointermove", ...c, mods);
  await send("pointerup", ...cells.at(-1)!, mods);
}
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

test("⇧ draws straight from the last point, to the next on the same thing", async () => {
  await bare();
  await click(0, 0, { shiftKey: true });
  expect(row(0)).toBe("A.....");
  await click(3, 3, { shiftKey: true });
  await click(3, 5, { shiftKey: true });
  expect(rows()).toEqual(["A.....", ".A....", "..A...", "...A..", "...A..", "...A.."]);
  undoEdit();
  expect(row(5)).toBe("......");
  // Another sprite has no last point.
  await bare();
  await click(2, 2, { shiftKey: true });
  expect(rows().join("").replaceAll(".", "")).toBe("A");
});

test("⇧ makes a square of a box and a line level, upright or 45°", async () => {
  await bare();
  key("keydown", "r");
  await drag([[0, 0], [3, 1]], { shiftKey: true }); // prettier-ignore
  expect(rows().slice(0, 5)).toEqual(["AAAA..", "A..A..", "A..A..", "AAAA..", "......"]);
  await bare();
  key("keydown", "l");
  await drag([[0, 5], [5, 4]], { shiftKey: true }); // prettier-ignore
  expect([row(4), row(5)]).toEqual(["......", "AAAAAA"]);
});

test("⇧ and a tool's key is its other way, and the key alone its own", async () => {
  await bare();
  key("keydown", "R", { shiftKey: true });
  await drag([[0, 0], [2, 2]]); // prettier-ignore
  expect(rows().slice(0, 3)).toEqual(["AAA...", "AAA...", "AAA..."]);
  key("keydown", "r");
  await drag([[3, 3], [5, 5]]); // prettier-ignore
  expect(rows().slice(3)).toEqual(["...AAA", "...A.A", "...AAA"]);
  editor.ink = "B";
  key("keydown", "G", { shiftKey: true });
  await click(0, 0);
  expect(rows()).toEqual(["BBB...", "BBB...", "BBB...", "...BBB", "...B.B", "...BBB"]);
  editor.ink = "A";
  key("keydown", "g");
  await click(0, 0);
  expect([row(2), row(3)]).toEqual(["AAA...", "...BBB"]);
});

test("[ and ] size the brush of the tool in hand", async () => {
  await bare();
  for (let i = 0; i < 2; i++) key("keydown", "]", { code: "BracketRight" });
  await drag([[1, 1], [3, 1]]); // prettier-ignore
  expect(rows().slice(0, 4)).toEqual(["AAAAA.", "AAAAA.", "AAAAA.", "......"]);
  const box = host.querySelector(".pointed rect")!;
  expect([box.getAttribute("width"), box.getAttribute("x")]).toEqual(["3", "2"]);
  key("keydown", "e");
  await click(0, 0);
  expect(row(0)).toBe(".AAAA.");
  // A Nordic keyboard has another letter there.
  key("keydown", "b");
  key("keydown", "å", { code: "BracketLeft" });
  expect(editor.brush).toEqual({ pencil: 2, eraser: 1, line: 1 });
});

test("a pixel-perfect line has no corners, and is one step to undo", async () => {
  await bare();
  const stair: [number, number][] = [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2]]; // prettier-ignore
  await drag(stair);
  expect(rows().slice(0, 3)).toEqual(["AA....", ".AA...", "..A..."]);
  undoEdit();
  editor.pixelPerfect = true;
  await drag(stair);
  expect(rows().slice(0, 3)).toEqual(["A.....", ".A....", "..A..."]);
  undoEdit();
  expect(rows().join("")).toBe(".".repeat(36));
});

test("the right button draws with the second colour once it is set to, and ⌃ has the menu", async () => {
  await bare();
  editor.ink2 = "B";
  const right = { button: 2, buttons: 2 };
  const asked = async (mods: MouseEventInit = {}) => {
    const { left, top } = canvas().getBoundingClientRect();
    const at = { clientX: left + 5, clientY: top + 5 };
    canvas().dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, ...at, ...mods }));
    await sleep(20);
    const { open } = menu;
    closeMenu();
    return open;
  };
  const press = async (mods: PointerEventInit = {}) => {
    await send("pointerdown", 0, 0, { ...right, ...mods });
    const opened = await asked(mods);
    await send("pointerup", 0, 0, { button: 2, ...mods });
    return opened;
  };
  expect([await press(), row(0)]).toEqual([true, "......"]);
  editor.rightDraws = true;
  expect([await press(), row(0)]).toEqual([false, "B....."]);
  expect(editor.second).toBe(false);
  undoEdit();
  expect([await press({ ctrlKey: true }), row(0)]).toEqual([true, "......"]);
  editor.tool = "select";
  expect(await press()).toBe(true);
});

test("a swatch's menu draws its pixels in the colour in hand, on every frame", async () => {
  loadSprite(
    { ...structuredClone(SPRITE), frames: [SPRITE.frames[0], SPRITE.frames[0]] },
    "t.json",
  );
  editor.ink = "A";
  await sleep(40);
  swatch("B").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
  await sleep(20);
  const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  items.find((el) => el.textContent?.includes("Replace with A"))!.click();
  expect(editor.sprite.frames.map((f) => f[0])).toEqual(["..A...", "..A..."]);
  expect(Object.keys(editor.sprite.palette)).toEqual(["A", "B"]);
});

test("a right-click on a tool has what it can be set to", async () => {
  const tool = (name: string) => host.querySelector<HTMLElement>(`.rail [aria-label="${name}"]`)!;
  const choose = async (name: string, item: string) => {
    tool(name).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
    await sleep(20);
    const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    items.find((el) => el.textContent?.includes(item))!.click();
    await sleep(20);
  };
  await choose("Eraser", "4 px");
  expect([editor.tool, editor.brush.eraser]).toEqual(["eraser", 4]);
  await choose("Ellipse", "Filled ellipse");
  expect([editor.tool, editor.other.ellipse]).toEqual(["ellipse", true]);
});
