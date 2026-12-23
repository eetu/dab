// Mirror, in a real browser: one half drawn over the other from the dialog the menus open, all
// of a sprite in depth or only what is selected, as one step to undo.
import { slicePath } from "dab-core";
import { mount, unmount } from "svelte";
import { beforeEach, expect, test } from "vitest";

import App from "../App.svelte";
import { clearSelection, editor, loadSprite, selectBox, undoEdit } from "../lib/editor.svelte";
import { closeMenu, menu } from "../lib/menu.svelte";
import { closeMirror, mirroring, openMirror } from "../lib/mirror.svelte";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Four across and three deep, drawn on its right and its front alone. */
const CART = {
  name: "cart",
  w: 4,
  h: 1,
  palette: { R: "#ff0000", B: "#0000ff" },
  frames: [["RRBR"]],
  slices: [{ frames: [["RRRB"]] }, { frames: [["RRRR"]] }],
};
const rows = () => [editor.sprite.frames, ...editor.sprite.slices!.map((l) => l.frames)].flat(2);
const press = async (label: string) => {
  const all = [...document.querySelectorAll<HTMLElement>("[role=dialog] button")];
  all.find((b) => b.textContent!.trim() === label)!.click();
  await sleep(20);
};

beforeEach(async () => {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.appendChild(host);
  const app = mount(App, { target: host });
  await sleep(40);
  loadSprite(CART, "cart.json");
  mirroring.from = "right";
  await sleep(40);
  return () => {
    closeMirror();
    closeMenu();
    clearSelection();
    unmount(app);
    host.remove();
  };
});

test("the sprite's menu opens it, and it says what goes before it does it", async () => {
  const root = document.querySelector("ul li") as HTMLElement;
  root.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  await sleep(20);
  const item = menu.items.find((i) => "label" in i && i.label === "Mirror…");
  (item as { run: () => void }).run();
  closeMenu();
  await sleep(20);
  const dialog = document.querySelector("[role=dialog]")!;
  expect(dialog.textContent).toMatch(/2 cells of the left change, 2 of them drawn on now/);
  await press("Draw over the left");
  expect(document.querySelector("[role=dialog]")).toBeNull();
  expect(rows()).toEqual(["RBBR", "BRRB", "RRRR"]);
  undoEdit();
  expect(rows()).toEqual(["RRBR", "RRRB", "RRRR"]);
});

test("front goes over back, through the slices, from whichever is in hand", async () => {
  editor.path = slicePath(1);
  openMirror();
  await sleep(20);
  await press("Front");
  await press("Draw over the back");
  expect(rows()).toEqual(["RRBR", "RRRB", "RRBR"]);
});

test("with cells selected, only those go over", async () => {
  editor.path = slicePath(1);
  selectBox({ x: 2, y: 0 }, { x: 3, y: 0 });
  openMirror();
  await sleep(20);
  await press("Draw over the left");
  expect(rows()).toEqual(["RRBR", "BRRB", "RRRR"]);
});

test("what matches already leaves nothing to press", async () => {
  loadSprite({ name: "even", w: 2, h: 1, palette: CART.palette, frames: [["RR"]] }, "even.json");
  openMirror();
  await sleep(20);
  const dialog = document.querySelector("[role=dialog]")!;
  expect(dialog.textContent).toContain("The left already matches.");
  expect(dialog.textContent).not.toContain("Front");
  expect(dialog.querySelector<HTMLButtonElement>(".go")!.disabled).toBe(true);
});
