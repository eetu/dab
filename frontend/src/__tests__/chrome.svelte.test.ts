// The app's own chrome: the theme switch, the help, and the first visit.
import { mount, unmount } from "svelte";
import { beforeEach, expect, onTestFinished, test } from "vitest";

import App from "../App.svelte";
import { editor, loadSprite } from "../lib/editor.svelte";
import { panels, setDock, toggleFold } from "../lib/panels.svelte";
import { recallPrefs } from "../lib/persist";
import { setBackdrop, setTheme, theme } from "../lib/theme.svelte";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
      setTheme("auto");
      setBackdrop("auto");
    },
  };
  await sleep(60);
  return () => app.stop();
});

test("the theme switch writes the attribute the tokens read", async () => {
  const scheme = () => getComputedStyle(document.documentElement).colorScheme;
  setTheme("light");
  expect(document.documentElement.dataset.theme).toBe("light");
  expect(scheme().split(" ").sort()).toEqual(["light", "only"]);
  expect(theme.choice).toBe("light");
  setTheme("dark");
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(scheme().split(" ").sort()).toEqual(["dark", "only"]);
  // Auto resolves against the system rather than pinning either.
  setTheme("auto");
  expect(["light", "dark"]).toContain(document.documentElement.dataset.theme);
  // And the choice survives a "reload" (a fresh read of prefs).
  expect(recallPrefs().theme).toBe("auto");
});

test("settings opens from the header and Escape closes it", async () => {
  const gear = [...app.host.querySelectorAll("header button")].find(
    (b) => b.getAttribute("aria-label") === "Settings",
  ) as HTMLButtonElement;
  expect(gear).toBeTruthy();
  gear.click();
  await sleep(60);
  const dialog = document.querySelector("[role=dialog][aria-label=Settings]");
  expect(dialog).toBeTruthy();
  // Theme options are right there.
  const labels = [...dialog!.querySelectorAll("button")].map((b) => b.textContent?.trim());
  for (const want of ["Auto", "Dark", "Light"]) expect(labels).toContain(want);
  document.activeElement?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  await sleep(40);
  expect(document.querySelector("[role=dialog][aria-label=Settings]")).toBeNull();
});

test("? opens the help, which knows the tools and the keys", async () => {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "?", bubbles: true }));
  await sleep(60);
  const dialog = document.querySelector("[role=dialog][aria-label='How dab works']");
  expect(dialog).toBeTruthy();
  const text = dialog!.textContent ?? "";
  expect(text).toContain("Pencil");
  expect(text).toContain("Right-click a row");
  expect(text).toContain("Parts");
  // Keys are inert while it is up — the dialog owns the keyboard.
  const before = editor.tool;
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "e", bubbles: true }));
  await sleep(20);
  expect(editor.tool).toBe(before);
});

test("a first visit opens the help by itself, once", async () => {
  app.stop();
  localStorage.removeItem("sprite-editor:prefs");
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.appendChild(host);
  const mounted = mount(App, { target: host });
  await sleep(150);
  const dialog = document.querySelector("[role=dialog][aria-label='How dab works']");
  expect(dialog).toBeTruthy();
  // And the document behind it is the example car, wheel resolved and all —
  // a first visit must not open on a blank 16×16.
  expect(editor.sprite.name).toBe("car");
  expect(editor.sprite.parts?.length).toBe(5);
  const { resolvePart } = await import("../lib/editor.svelte");
  expect(resolvePart("wheel")?.frames.length).toBe(3);
  // Closing marks it seen, so the next mount stays quiet.
  const draw = [...dialog!.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === "Draw",
  ) as HTMLButtonElement;
  draw.click();
  await sleep(40);
  expect(recallPrefs().seenHelp).toBe(true);
  unmount(mounted);
  host.remove();
  // Restore for the harness teardown, which will run app.stop() again harmlessly.
  const host2 = document.createElement("div");
  document.body.appendChild(host2);
  const m2 = mount(App, { target: host2 });
  await sleep(40);
  expect(document.querySelector("[role=dialog][aria-label='How dab works']")).toBeNull();
  unmount(m2);
  host2.remove();
  app = { host: host2, stop: () => {} };
});

test("a restored draft of the example keeps its wheels", async () => {
  // The Pages case: no folder, a draft using the example wheel, a reload.
  app.stop();
  const { rememberDraft } = await import("../lib/persist");
  const { exampleCar } = await import("../lib/examples");
  rememberDraft(exampleCar(), null);
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.appendChild(host);
  const mounted = mount(App, { target: host });
  await sleep(150);
  const { resolvePart } = await import("../lib/editor.svelte");
  expect(editor.sprite.name).toBe("car");
  expect(editor.dirty).toBe(true);
  // The sheet came back under it, so the borrowed wheels draw.
  expect(resolvePart("wheel")?.frames.length).toBe(3);
  unmount(mounted);
  host.remove();
  const { clearDraft } = await import("../lib/persist");
  clearDraft();
  app = { host, stop: () => {} };
});

test("a drag over the editor selects no text, but what is there to be copied", async () => {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "?", bubbles: true }));
  editor.statusBad = true;
  await sleep(60);
  const selects = (q: string) => getComputedStyle(document.querySelector(q)!).userSelect;
  for (const q of ["canvas", "header.bar button", ".tree li .name", '[role="dialog"] h2'])
    expect(selects(q), q).toBe("none");
  for (const q of ["input", '[role="dialog"] .cols p', "footer .msg"])
    expect(selects(q), q).toBe("text");
  editor.statusBad = false;
});

test("the header's controls are all one height", async () => {
  const frames = [["A"]];
  loadSprite(
    { name: "deep", w: 1, h: 1, palette: { A: "#ff0000" }, frames, slices: [{ frames }] },
    "deep.json",
  );
  await sleep(60);
  const all = [...app.host.querySelectorAll("header.bar :is(button, select, .seg)")].filter(
    (el) => !el.parentElement!.matches(".seg"),
  );
  expect(all.length).toBeGreaterThan(8);
  expect(new Set(all.map((el) => el.getBoundingClientRect().height)).size).toBe(1);
});

test("the frames are as high as their edge is dragged to, and reset by a double-click", async () => {
  onTestFinished(() => setDock());
  const edge = app.host.querySelector<HTMLElement>('[aria-label="Height of the frames"]')!;
  const high = () => Math.round(edge.parentElement!.getBoundingClientRect().height);
  const at = (type: string, clientY: number) =>
    edge.dispatchEvent(new PointerEvent(type, { clientY, pointerId: 1, bubbles: true }));
  const usual = high();
  at("pointerdown", 500);
  at("pointermove", 460);
  at("pointerup", 460);
  await sleep(20);
  expect(high()).toBe(usual + 40);
  expect(JSON.parse(localStorage.getItem("dab.chrome")!).dock).toBe(usual + 40);
  edge.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
  await sleep(20);
  expect(high()).toBe(usual + 56);
  edge.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  await sleep(20);
  expect(high()).toBe(usual);
});

test("the backdrop goes by the theme, until one is picked", async () => {
  const cell = [["A"]];
  const deep = { frames: cell, slices: [{ frames: cell }] };
  loadSprite({ name: "box", w: 1, h: 1, palette: { A: "#ff0000" }, ...deep }, "box.json");
  if (panels.folded.voxels) toggleFold("voxels");
  await sleep(40);
  const seenOn = () =>
    [".stage", '[data-testid="voxels"]'].map((at) => {
      const { backgroundImage } = getComputedStyle(app.host.querySelector(at)!);
      return backgroundImage.includes("rgb(236, 236, 240)") ? "light" : "dark";
    });
  const choices = '[aria-label="What the sprite is seen against"]';
  const pick = (label: string) =>
    app.host.querySelector<HTMLElement>(`${choices} [aria-label="${label}"]`)!.click();
  setTheme("light");
  expect(seenOn()).toEqual(["light", "light"]);
  setTheme("dark");
  expect(seenOn()).toEqual(["dark", "dark"]);
  pick("Light");
  expect(seenOn()).toEqual(["light", "light"]);
  expect(recallPrefs().backdrop).toBe("light");
  setTheme("light");
  pick("Dark");
  expect(seenOn()).toEqual(["dark", "dark"]);
  toggleFold("voxels");
});
