// Palette variants: one drawing, more than one colourway.
//
// A variant names alternate colours for some of the palette's characters and
// inherits the rest, so recolouring a two-tone sign means naming two colours
// rather than repainting it. What is only checkable here is that the editor
// previews the variant a consumer would draw — the fallback rule itself is tested
// in core.
import { cellColour } from "dab-core";
import { mount, unmount } from "svelte";
import { beforeEach, expect, test } from "vitest";

import App from "../App.svelte";
import {
  addCycle,
  addVariant,
  clearVariantColour,
  dropMatching,
  editor,
  loadSprite,
  recolour,
  removeVariant,
  renameVariant,
  selectNode,
  setColour,
  setVariantColour,
  undoEdit,
} from "../lib/editor.svelte";
import { peek } from "../lib/peek.svelte";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Two characters, so a variant can override one and inherit the other. */
const SIGN = () => ({
  name: "sign",
  w: 2,
  h: 1,
  palette: { A: "#ff0000", B: "#0000ff" },
  frames: [["AB"]],
});

let app: { host: HTMLElement; stop: () => void };
beforeEach(async () => {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.appendChild(host);
  const mounted = mount(App, { target: host });
  app = {
    host,
    stop: () => {
      unmount(mounted);
      host.remove();
    },
  };
  await sleep(40);
  loadSprite(structuredClone(SIGN()), "sign.json");
  editor.variant = null;
  await sleep(40);
  return () => app.stop();
});

test("a new variant has the palette's colours, and follows them until it is edited", () => {
  addVariant("cyan");
  expect(editor.variant).toBe("cyan");
  expect(cellColour(editor.sprite, "A", "cyan")).toBe("#ff0000");
  setColour("A", "#00ff00");
  expect(cellColour(editor.sprite, "A", "cyan")).toBe("#00ff00");
});

test("a variant overrides what it names and inherits the rest", () => {
  addVariant("cyan");
  setVariantColour("cyan", "A", "#00ffff");
  expect(cellColour(editor.sprite, "A", "cyan")).toBe("#00ffff");
  expect(cellColour(editor.sprite, "B", "cyan")).toBe("#0000ff");
  // The palette itself is untouched — that is the point of a variant.
  expect(cellColour(editor.sprite, "A", null)).toBe("#ff0000");
});

test("clearing an entry falls back to the palette rather than to nothing", () => {
  addVariant("cyan");
  setVariantColour("cyan", "A", "#00ffff");
  clearVariantColour("cyan", "A");
  expect(cellColour(editor.sprite, "A", "cyan")).toBe("#ff0000");
});

test("renaming keeps the colours and follows the selection", () => {
  addVariant("cyan");
  setVariantColour("cyan", "A", "#00ffff");
  renameVariant("cyan", "ice");
  expect(editor.variant).toBe("ice");
  expect(cellColour(editor.sprite, "A", "ice")).toBe("#00ffff");
  expect(editor.sprite.variants?.cyan).toBeUndefined();
});

test("removing the shown variant drops the preview back to the palette", () => {
  addVariant("cyan");
  removeVariant("cyan");
  expect(editor.variant).toBeNull();
  expect(editor.sprite.variants).toBeUndefined();
});

test("every variant edit is undoable", () => {
  addVariant("cyan");
  setVariantColour("cyan", "A", "#00ffff");
  undoEdit();
  expect(cellColour(editor.sprite, "A", "cyan")).toBe("#ff0000");
});

test("the canvas paints the shown variant, not the palette", async () => {
  addVariant("cyan");
  setVariantColour("cyan", "A", "#00ffff");
  await sleep(80);
  const canvas = app.host.querySelector("[data-testid=canvas]") as HTMLCanvasElement;
  const ctx = canvas.getContext("2d")!;
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  expect([r, g, b]).toEqual([0, 255, 255]);
});

const chip = (says: string) =>
  app.host.querySelector(`[aria-label="${says}"]`)!.closest("li") as HTMLElement;
const nameField = () =>
  app.host.querySelector('[aria-label^="Name of"]') as HTMLInputElement | null;
const swatch = (says: string) =>
  getComputedStyle(chip(says).querySelector(".swatch")!).backgroundImage;
const rename = async (says: string, to: string, key: string) => {
  chip(says)
    .querySelector(".label")!
    .dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  await sleep(20);
  const field = nameField()!;
  expect(document.activeElement).toBe(field);
  field.value = to;
  field.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  await sleep(20);
};

test("a press on a chip shows its variant, whose swatch has the colours that set it apart", async () => {
  addVariant("cyan");
  setVariantColour("cyan", "A", "#00ffff");
  editor.variant = null;
  await sleep(20);
  (chip("Show variant cyan").querySelector(".label") as HTMLElement).click();
  await sleep(20);
  expect(editor.variant).toBe("cyan");
  expect(chip("Show variant cyan").classList.contains("on")).toBe(true);
  // B is the same in both, so it is in neither swatch.
  expect(swatch("Show variant cyan")).toBe(
    "linear-gradient(to right, rgb(0, 255, 255) 0%, rgb(0, 255, 255) 100%)",
  );
  expect(swatch("Show the palette")).toBe(
    "linear-gradient(to right, rgb(255, 0, 0) 0%, rgb(255, 0, 0) 100%)",
  );
});

test("double-click on a name edits it: Enter takes it, Escape leaves it as it was", async () => {
  addVariant("cyan");
  await sleep(20);
  await rename("Show variant cyan", "ice", "Escape");
  expect([nameField(), Object.keys(editor.sprite.variants!)]).toEqual([null, ["cyan"]]);
  await rename("Show variant cyan", "ice", "Enter");
  expect([nameField(), Object.keys(editor.sprite.variants!)]).toEqual([null, ["ice"]]);

  addVariant("rust");
  await sleep(20);
  await rename("Show variant rust", "ice", "Enter");
  expect(Object.keys(editor.sprite.variants!)).toEqual(["ice", "rust"]);
  expect(editor.status).toBe("there is already a variant called ice");
});

test("a chip's menu renames in place, and is the same from its button", async () => {
  addVariant("cyan");
  await sleep(20);
  const items = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  const said = () => items().map((i) => i.textContent!.trim());
  chip("Show variant cyan").dispatchEvent(
    new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
  );
  await sleep(20);
  const pointed = said();
  (app.host.querySelector('[aria-label="Actions for cyan"]') as HTMLElement).click();
  await sleep(20);
  expect(said()).toEqual(pointed);
  items()
    .find((i) => i.textContent!.includes("Rename"))!
    .click();
  await sleep(60);
  expect(document.activeElement).toBe(nameField());
});

// ---------- the variant in the palette ----------

const cell = (ch: string) => app.host.querySelector(`[data-swatch="${ch}"]`) as HTMLElement;
const fill = (ch: string) => cell(ch).style.getPropertyValue("--fill");
const edge = (el: Element) =>
  (el.querySelector(".base") as HTMLElement | null)?.style.getPropertyValue("--base") ?? null;
const hexField = () => app.host.querySelector('[aria-label^="Hex for"]') as HTMLInputElement;
const ownBox = () => app.host.querySelector(".own input") as HTMLInputElement | null;
const typeHex = async (hex: string) => {
  hexField().value = hex;
  hexField().dispatchEvent(new Event("change", { bubbles: true }));
  await sleep(20);
};
const key = (type: string, init: KeyboardEventInit, on: EventTarget = document.body) =>
  on.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }));
const C = { key: "c", code: "KeyC" };
const peeking = () => app.host.querySelector('[role="listbox"]')!.classList.contains("peek");

test("the palette shows the variant's colours, and the palette's own at the edge of what differs", async () => {
  addVariant("cyan");
  setVariantColour("cyan", "A", "#00ffff");
  editor.ink = "A";
  await sleep(20);
  expect([fill("A"), edge(cell("A"))]).toEqual(["#00ffff", "#ff0000"]);
  expect([fill("B"), edge(cell("B"))]).toEqual(["#0000ff", null]);
  expect(hexField().value).toBe("#00ffff");
  editor.variant = null;
  await sleep(20);
  expect([fill("A"), edge(cell("A"))]).toEqual(["#ff0000", null]);
  expect(ownBox()).toBeNull();
});

test("a colour changed while a variant is shown is the variant's, until it is given back", async () => {
  addVariant("cyan");
  editor.ink = "B";
  await sleep(20);
  expect(ownBox()!.checked).toBe(false);
  await typeHex("#00ff00");
  expect(editor.sprite.palette.B).toBe("#0000ff");
  expect(editor.sprite.variants).toEqual({ cyan: { B: "#00ff00" } });
  expect(editor.status).toBe("B has its own colour in cyan");
  expect(ownBox()!.checked).toBe(true);

  ownBox()!.click();
  await sleep(20);
  expect(editor.sprite.variants).toEqual({ cyan: {} });
  expect(fill("B")).toBe("#0000ff");
  expect(editor.variant).toBe("cyan");
});

test("a sweep in the picker is one edit, and undone the colour is the palette's again", () => {
  addVariant("cyan");
  recolour("cyan", "A", "#111111", true);
  recolour("cyan", "A", "#222222", false);
  recolour("cyan", "A", "#333333", false);
  expect(editor.sprite.variants).toEqual({ cyan: { A: "#333333" } });
  undoEdit();
  expect(editor.sprite.variants).toEqual({ cyan: {} });
});

test("the palette's own colour can be changed while a variant is shown", async () => {
  addVariant("cyan");
  setVariantColour("cyan", "A", "#00ffff");
  await sleep(20);
  cell("A").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  await sleep(20);
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    .find((i) => i.textContent!.includes("Edit the palette's colour"))!
    .click();
  await sleep(20);
  const pop = document.querySelector('[role="dialog"][aria-label="Colour"]')!;
  expect(pop.textContent).toContain("A in the palette");
  const field = pop.querySelector(".hex") as HTMLInputElement;
  expect(field.value).toBe("#ff0000");
  field.value = "#800000";
  field.dispatchEvent(new Event("input", { bubbles: true }));
  await sleep(20);
  expect(editor.sprite.palette.A).toBe("#800000");
  expect(editor.sprite.variants).toEqual({ cyan: { A: "#00ffff" } });
});

test("with a slice in hand the variant changed is the sprite's", () => {
  loadSprite({ ...SIGN(), slices: [{ frames: [["BA"]] }] }, "sign.json");
  addVariant("cyan");
  selectNode(["#1"]);
  setVariantColour("cyan", "A", "#00ffff");
  setVariantColour("cyan", "A", "#00eeee", false);
  expect(editor.sprite.variants).toEqual({ cyan: { A: "#00eeee" } });
  expect("variants" in editor.sprite.slices![0]).toBe(false);
});

test("a part without the shown variant gets it with its first colour", () => {
  const door = { name: "door", x: 0, y: 0, w: 1, h: 1, palette: { D: "#ffffff" } };
  loadSprite({ ...SIGN(), parts: [{ ...door, frames: [["D"]] }] }, "sign.json");
  addVariant("cyan");
  selectNode(["door"]);
  expect(editor.variant).toBe("cyan");
  recolour("cyan", "D", "#00ffff");
  expect(editor.sprite.parts![0]).toMatchObject({ variants: { cyan: { D: "#00ffff" } } });
  expect(editor.sprite.variants).toEqual({ cyan: {} });
  expect(editor.status).toBe("door now has a variant cyan");
});

test("with a cycle on screen the palette shows and changes the palette", async () => {
  addCycle(["A", "B"]);
  editor.variant = editor.variant!.replace(/1$/, "2");
  editor.ink = "A";
  await sleep(20);
  expect([fill("A"), ownBox()]).toEqual(["#ff0000", null]);
  await typeHex("#00ff00");
  expect(editor.sprite.palette.A).toBe("#00ff00");
});

test("colours that match the palette's can be dropped from a variant at once", () => {
  addVariant("cyan");
  setVariantColour("cyan", "A", "#FF0000");
  setVariantColour("cyan", "B", "#00ffff");
  dropMatching("cyan");
  expect(editor.sprite.variants).toEqual({ cyan: { B: "#00ffff" } });
  undoEdit();
  expect(Object.keys(editor.sprite.variants!.cyan)).toEqual(["A", "B"]);
});

test("C held slides the palette's colours out, until it is let go", async () => {
  addVariant("cyan");
  setVariantColour("cyan", "A", "#00ffff");
  await sleep(20);
  key("keydown", C);
  await sleep(20);
  expect(peeking()).toBe(true);
  // By its place on the keyboard: with Shift by then down, it is another letter.
  key("keyup", { key: "C", code: "KeyC" });
  await sleep(20);
  expect(peeking()).toBe(false);

  // Neither the window left nor ⌘ pressed is followed by a keyup.
  key("keydown", C);
  window.dispatchEvent(new Event("blur"));
  expect(peek.on).toBe(false);
  key("keydown", C);
  key("keydown", { key: "Meta", code: "MetaLeft", metaKey: true });
  expect(peek.on).toBe(false);

  key("keydown", C, hexField());
  expect(peek.on).toBe(false);
});

test("C says so when there is nothing to compare", async () => {
  key("keydown", C);
  expect([peek.on, editor.status]).toEqual([false, "no variant shown"]);
  addVariant("cyan");
  key("keydown", C);
  expect([peek.on, editor.status]).toEqual([false, "cyan has the palette's colours"]);
});

test("the button held does as C does, by pointer and by Space", async () => {
  const button = () =>
    app.host.querySelector('[aria-label="Compare with the palette"]') as HTMLElement | null;
  addVariant("cyan");
  await sleep(20);
  expect(button()).toBeNull();
  setVariantColour("cyan", "A", "#00ffff");
  await sleep(20);
  const b = button()!;
  b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
  expect(peek.on).toBe(true);
  b.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
  expect(peek.on).toBe(false);
  key("keydown", { key: " ", code: "Space" }, b);
  expect(peek.on).toBe(true);
  key("keyup", { key: " ", code: "Space" }, b);
  expect(peek.on).toBe(false);
});
