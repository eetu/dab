// A folder served by dab's Vite plugin, against a fake of its API.
//
// The point of serving is that every write quotes the version it replaces, so
// a file the model rewrote while the editor had it open is a question, never a
// silent loss. The fake keeps the server's rules: If-Match must be the version
// on disk, If-None-Match: * means the file must not exist, a miss is 412 with
// the version there now.
import { toJson } from "dab-core";
import { mount, unmount } from "svelte";
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from "vitest";

import App from "../App.svelte";
import { settle } from "../lib/dialog.svelte";
import { editor, history, loadSprite, paint, turnTo, undoEdit } from "../lib/editor.svelte";
import {
  Conflict,
  type Folder,
  listSprites,
  saveSprite,
  servedFolder,
  takeVersion,
} from "../lib/files";
import { clearDraft, rememberDraft, rememberFile } from "../lib/persist";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const sign = (row: string, name = "sign") => ({
  name,
  w: 2,
  h: 1,
  palette: { A: "#ff0000", B: "#0000ff" },
  frames: [[row]],
});

/** The folder the fake serves, as the plugin names it: by its path. */
const ROOT = "/work/game/src/sprites";

type Call = { method: string; file: string; match?: string; fresh?: boolean };

function fakeApi() {
  let n = 0;
  const disk = new Map<string, { text: string; version: string }>();
  const write = (file: string, text: string) => disk.set(file, { text, version: `v${++n}` });
  const calls: Call[] = [];
  /** Whether the dev server runs. */
  const server = { up: true };
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  const fetch = async (url: string, init: RequestInit = {}) => {
    if (!server.up) throw new TypeError("Failed to fetch");
    const { pathname: path, searchParams } = new URL(url, location.href);
    const meant = searchParams.get("root");
    if (meant && meant !== ROOT) return json(409, { error: "another folder" });
    if (!path.startsWith("/__dab/api/files")) return new Response("", { status: 404 });
    const file = decodeURIComponent(path.slice("/__dab/api/files/".length));
    const headers = (init.headers ?? {}) as Record<string, string>;
    const method = init.method ?? "GET";
    const match = headers["if-match"]?.replace(/"/g, "");
    calls.push({ method, file, match, fresh: headers["if-none-match"] === "*" });
    const now = disk.get(file);
    if (!file) {
      const entries = [...disk].map(([f, d]) => ({
        file: f,
        version: d.version,
        sprite: JSON.parse(d.text),
      }));
      return json(200, { name: "sprites", root: ROOT, entries, problems: [] });
    }
    if (match ? now?.version !== match : now) {
      return json(412, { error: "stale", version: now?.version ?? null });
    }
    if (method === "DELETE") {
      disk.delete(file);
      return new Response(null, { status: 204 });
    }
    write(file, String(init.body));
    return json(200, { file, version: disk.get(file)!.version, changed: true });
  };
  return { disk, write, calls, fetch, server };
}

let api: ReturnType<typeof fakeApi>;

/** The change feed, faked: the test says when a file changed on disk. */
class FakeFeed {
  static open: FakeFeed[] = [];
  onmessage: ((e: MessageEvent<string>) => void) | null = null;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  readyState = 1;
  constructor(readonly url: string) {
    FakeFeed.open.push(this);
    queueMicrotask(() => this.onopen?.());
  }
  close() {
    FakeFeed.open = FakeFeed.open.filter((f) => f !== this);
  }
}
/** Something else — the model — wrote `file`; the feed says so. */
function theyWrote(file: string, rows: string) {
  api.write(file, toJson(sign(rows)));
  const version = api.disk.get(file)!.version;
  for (const f of FakeFeed.open) {
    f.onmessage?.({ data: JSON.stringify({ file, version }) } as MessageEvent<string>);
  }
}

/** Draw `rows` in the editor, unsaved. */
function draw(rows: string) {
  editor.sprite = { ...editor.sprite, frames: [[rows]] };
  editor.dirty = true;
}

beforeEach(() => {
  api = fakeApi();
  api.write("sign.json", toJson(sign("AB")));
  vi.stubGlobal("fetch", api.fetch);
  vi.stubGlobal("EventSource", FakeFeed);
});
afterEach(() => {
  vi.unstubAllGlobals();
  // Nothing saves itself behind a question, so one left open is not left for the next test.
  settle(null);
});

test("a served folder is found, and a save quotes the version it was listed at", async () => {
  const folder = (await servedFolder())!;
  expect(folder).toMatchObject({ kind: "served", name: "sprites" });
  const { entries } = await listSprites(folder);
  expect(entries.map((e) => e.file)).toEqual(["sign.json"]);

  await saveSprite(folder, sign("BB"), "sign.json");
  expect(api.calls.at(-1)).toMatchObject({ method: "PUT", file: "sign.json", match: "v1" });
  expect(api.disk.get("sign.json")!.text).toBe(toJson(sign("BB")));
});

test("a file changed since it was listed is a Conflict, and overwriting is a second, explicit step", async () => {
  const folder = (await servedFolder())! as Folder;
  await listSprites(folder);
  api.write("sign.json", toJson(sign("AA"))); // the model, meanwhile

  const err = await saveSprite(folder, sign("BB"), "sign.json").catch((e: unknown) => e);
  expect(err).toBeInstanceOf(Conflict);
  expect((err as Conflict).current).toBe("v2");
  expect(api.disk.get("sign.json")!.text).toBe(toJson(sign("AA")));

  takeVersion(folder, err as Conflict);
  await saveSprite(folder, sign("BB"), "sign.json");
  expect(api.disk.get("sign.json")!.text).toBe(toJson(sign("BB")));
});

test("a new file says it is new, and a rename deletes the old file at its version", async () => {
  const folder = (await servedFolder())!;
  await listSprites(folder);
  const res = await saveSprite(folder, sign("AB", "board"), "sign.json");
  expect(res).toEqual({ file: "board.json", removed: "sign.json" });
  expect(api.calls.find((c) => c.method === "PUT")).toMatchObject({
    file: "board.json",
    fresh: true,
  });
  expect(api.calls.find((c) => c.method === "DELETE")).toMatchObject({
    file: "sign.json",
    match: "v1",
  });
  expect([...api.disk.keys()]).toEqual(["board.json"]);
});

/** The app mounted over the fake folder; `stop` takes it down. */
async function mountApp() {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.appendChild(host);
  const app = mount(App, { target: host });
  await sleep(80);
  return {
    host,
    stop: () => {
      unmount(app);
      host.remove();
      clearDraft();
    },
  };
}

test("a draft from elsewhere — the demo car — is not restored over a served folder", async () => {
  rememberDraft({ ...sign("AA"), name: "car" }, null);
  const { stop } = await mountApp();
  try {
    expect(editor.sprite.name).not.toBe("car");
    expect(editor.dirty).toBe(false);
    expect(editor.status).toContain("sprites: 1 sprite — open one");
  } finally {
    stop();
  }
});

test("a first visit to a served folder opens neither the help nor the demo car", async () => {
  localStorage.setItem("sprite-editor:prefs", JSON.stringify({ seenHelp: false }));
  const { host, stop } = await mountApp();
  try {
    expect(editor.sprite.name).not.toBe("car");
    const helpButton = host.querySelector("header button[title^='Help']");
    expect(helpButton?.classList.contains("active") ?? false).toBe(false);
    expect(document.querySelector("[role=dialog], .veil")).toBeNull();
  } finally {
    stop();
    localStorage.setItem("sprite-editor:prefs", JSON.stringify({ seenHelp: true }));
  }
});

test("a draft from another project whose folder is also called sprites stays out", async () => {
  rememberDraft(sign("BB"), "sign.json", "/work/other/src/sprites");
  const { stop } = await mountApp();
  try {
    expect(editor.dirty).toBe(false);
    expect(editor.sprite.frames[0]).not.toEqual(["BB"]);
  } finally {
    stop();
  }
});

test("a draft drawn in this served folder comes back", async () => {
  rememberDraft(sign("BB"), "sign.json", ROOT);
  const { stop } = await mountApp();
  try {
    expect(editor.sprite.frames[0]).toEqual(["BB"]);
    expect(editor.dirty).toBe(true);
  } finally {
    stop();
  }
});

test("the editor opens on the served folder, and asks before saving over a newer file", async () => {
  const { host, stop } = await mountApp();
  try {
    const folderButton = [...host.querySelectorAll("header button")].find((b) =>
      b.textContent?.includes("Folder: sprites"),
    ) as HTMLButtonElement;
    expect(folderButton.disabled).toBe(true);

    loadSprite(sign("AB"), "sign.json");
    editor.sprite = { ...editor.sprite, frames: [["BB"]] };
    editor.dirty = true;
    api.write("sign.json", toJson(sign("AA"))); // the model, meanwhile

    const save = host.querySelector("header button.save") as HTMLButtonElement;
    save.click();
    await sleep(80);
    const overwrite = [...document.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Overwrite",
    );
    expect(overwrite).toBeTruthy();
    expect(api.disk.get("sign.json")!.text).toBe(toJson(sign("AA")));

    overwrite!.click();
    await sleep(80);
    expect(api.disk.get("sign.json")!.text).toBe(toJson(sign("BB")));
    expect(editor.dirty).toBe(false);
  } finally {
    stop();
  }
});

/** The app on the served folder, with sign.json open as it is on disk. */
async function openSign() {
  const app = await mountApp();
  loadSprite(sign("AB"), "sign.json");
  return app;
}

test("a file the model rewrote is reloaded as one step undo takes back", async () => {
  const { stop } = await openSign();
  try {
    theyWrote("sign.json", "AA");
    await sleep(60);
    expect(editor.sprite.frames[0]).toEqual(["AA"]);
    expect(editor.dirty).toBe(false);
    expect(history.undo).toBe(1);
    expect(editor.status).toContain("sign.json changed on disk — reloaded");

    undoEdit();
    expect(editor.sprite.frames[0]).toEqual(["AB"]);
  } finally {
    stop();
  }
});

test("unsaved work is never replaced: it is kept, and Save asks before writing over theirs", async () => {
  const { host, stop } = await openSign();
  try {
    editor.sprite = { ...editor.sprite, frames: [["BB"]] };
    editor.dirty = true;
    theyWrote("sign.json", "AA");
    await sleep(60);
    expect(editor.sprite.frames[0]).toEqual(["BB"]);
    expect(editor.statusBad).toBe(true);
    expect(editor.status).toContain("your edits are kept");

    (host.querySelector("header button.save") as HTMLButtonElement).click();
    await sleep(80);
    const overwrite = [...document.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Overwrite",
    );
    expect(overwrite).toBeTruthy();
    expect(api.disk.get("sign.json")!.text).toBe(toJson(sign("AA")));
    (document.querySelector(".veil") as HTMLElement | null)?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  } finally {
    stop();
  }
});

test("with nothing open, a file the model makes opens, and what is drawn next shows", async () => {
  const { stop } = await mountApp();
  try {
    loadSprite({ ...sign(".."), name: "untitled" }, null);
    theyWrote("boat.json", "AB");
    await sleep(60);
    expect(editor.file).toBe("boat.json");
    theyWrote("boat.json", "BB");
    await sleep(60);
    expect(editor.sprite.frames[0]).toEqual(["BB"]);
  } finally {
    stop();
  }
});

test("a file the model makes does not take the place of a drawing not saved yet", async () => {
  const { stop } = await mountApp();
  try {
    loadSprite({ ...sign("AA"), name: "untitled" }, null);
    editor.dirty = true;
    theyWrote("boat.json", "BB");
    await sleep(60);
    expect(editor.file).toBeNull();
    expect(editor.sprite.frames[0]).toEqual(["AA"]);
  } finally {
    stop();
  }
});

test("this tab's own save coming back on the feed is not news", async () => {
  const { host, stop } = await openSign();
  try {
    editor.sprite = { ...editor.sprite, frames: [["BB"]] };
    editor.dirty = true;
    (host.querySelector("header button.save") as HTMLButtonElement).click();
    await sleep(80);
    const saved = api.disk.get("sign.json")!;
    for (const f of FakeFeed.open) {
      f.onmessage?.({
        data: JSON.stringify({ file: "sign.json", version: saved.version }),
      } as MessageEvent<string>);
    }
    await sleep(60);
    expect(editor.status).toBe("saved sign.json");
    expect(history.undo).toBe(0);
  } finally {
    stop();
  }
});

/** The header's word on the open sprite: Unsaved, Saving… or Saved. */
const label = (host: HTMLElement) => host.querySelector("header button.save")?.textContent?.trim();
const disk = (file = "sign.json") => JSON.parse(api.disk.get(file)!.text).frames[0];
const puts = () => api.calls.filter((c) => c.method === "PUT").length;

test("an open file saves itself once you pause, one write for a run of edits", async () => {
  const { host, stop } = await openSign();
  try {
    expect(label(host)).toBe("Saved");
    for (const rows of [".B", "BB", "BA"]) {
      draw(rows);
      await sleep(100);
      expect(label(host)).toBe("Saving…");
    }
    expect(puts()).toBe(0);
    await sleep(600);
    expect(disk()).toEqual(["BA"]);
    expect(puts()).toBe(1);
    expect(label(host)).toBe("Saved");
    expect(editor.dirty).toBe(false);
  } finally {
    stop();
  }
});

test("turned to be drawn on from the top, a file is written cut as it was, that cell alone changed", async () => {
  const deep = { ...sign("AB"), slices: [{ name: "far", frames: [["BA"]] }] };
  api.write("sign.json", toJson(deep));
  localStorage.setItem("sprite-editor:file", "sign.json");
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.append(host);
  const app = mount(App, { target: host });
  onTestFinished(async () => {
    await unmount(app);
    host.remove();
  });
  await vi.waitFor(() => expect(editor.file).toBe("sign.json"));
  const puts = () => api.calls.filter((c) => c.method === "PUT").length;

  turnTo("top");
  await sleep(1200);
  expect(puts(), "turned alone, nothing is written").toBe(0);

  editor.ink = "B";
  paint([[0, 1]], true);
  await vi.waitFor(() => expect(puts()).toBe(1), 4000);
  expect(api.disk.get("sign.json")!.text).toBe(toJson({ ...deep, frames: [["BB"]] }));
  await sleep(100);
  expect([editor.dirty, editor.side]).toEqual([false, "top"]);
});

test("what it saved, undo takes back on disk too, and so does the model's write", async () => {
  const { stop } = await openSign();
  try {
    theyWrote("sign.json", "AA");
    await sleep(60);
    undoEdit();
    await sleep(600);
    expect(disk()).toEqual(["AB"]);
    expect(editor.sprite.frames[0]).toEqual(["AB"]);
  } finally {
    stop();
  }
});

test("Revert goes back to the file as it was opened, and after a reload still does", async () => {
  const revert = (host: HTMLElement) =>
    [...host.querySelectorAll("header button")].find((b) => b.textContent?.trim() === "Revert") as
      HTMLButtonElement | undefined;
  const row = (host: HTMLElement) =>
    [...host.querySelectorAll("button")].find((b) => b.title === "Open sign.json") ??
    [...host.querySelectorAll<HTMLElement>("li button")].find((b) =>
      b.textContent?.includes("sign"),
    )!;
  let app = await mountApp();
  try {
    loadSprite({ ...sign(".."), name: "untitled" }, null);
    await sleep(20);
    row(app.host).click();
    await sleep(60);
    expect(editor.file).toBe("sign.json");
    expect(revert(app.host)).toHaveProperty("disabled", true);
    draw("BB");
    await sleep(600);
    expect(disk()).toEqual(["BB"]);
    expect(revert(app.host)).toHaveProperty("disabled", false);

    app.stop();
    app = await mountApp();
    expect(editor.sprite.frames[0]).toEqual(["BB"]);
    revert(app.host)!.click();
    await sleep(600);
    expect(disk()).toEqual(["AB"]);
    expect(label(app.host)).toBe("Saved");
    undoEdit();
    expect(editor.sprite.frames[0]).toEqual(["BB"]);
  } finally {
    app.stop();
  }
});

test("a file someone else wrote is in the way until you choose: Save asks, Revert takes theirs", async () => {
  const { host, stop } = await openSign();
  try {
    draw("BB");
    theyWrote("sign.json", "AA");
    await sleep(700);
    expect(disk()).toEqual(["AA"]);
    expect(label(host)).toBe("Unsaved");
    draw(".B"); // and drawing on does not write over it either
    await sleep(700);
    expect(disk()).toEqual(["AA"]);
    expect(puts()).toBe(0);

    [...host.querySelectorAll("header button")]
      .find((b) => b.textContent?.trim() === "Revert")!
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await sleep(20);
    expect(editor.sprite.frames[0]).toEqual(["AA"]);
    expect(label(host)).toBe("Saved");
    undoEdit();
    expect(editor.sprite.frames[0]).toEqual([".B"]);
  } finally {
    stop();
  }
});

test("a rename moves the file, but not onto another sprite's", async () => {
  api.write("boat.json", toJson(sign("AA", "boat")));
  const { host, stop } = await openSign();
  try {
    editor.sprite = { ...editor.sprite, name: "boat" };
    editor.dirty = true;
    await sleep(600);
    expect(editor.status).toContain("boat.json already exists");
    expect(label(host)).toBe("Unsaved");
    expect(disk("boat.json")).toEqual(["AA"]);

    editor.sprite = { ...editor.sprite, name: "board" };
    await sleep(600);
    expect([...api.disk.keys()].sort()).toEqual(["board.json", "boat.json"]);
    expect(editor.file).toBe("board.json");
    expect(label(host)).toBe("Saved");
  } finally {
    stop();
  }
});

test("the server stops and comes back: the work is kept, and saved when it can be", async () => {
  const { host, stop } = await openSign();
  try {
    api.server.up = false;
    FakeFeed.open[0].onerror?.();
    draw("BB");
    await sleep(2700);
    expect(host.textContent).toContain("Folder: sprites, offline");
    expect(label(host)).toBe("Unsaved");
    expect(editor.dirty).toBe(true);
    (host.querySelector("header button.save") as HTMLButtonElement).click();
    await sleep(60);
    expect(editor.status).toContain("not saved — the dev server is not running");

    api.server.up = true;
    FakeFeed.open[0].onopen?.();
    await sleep(700);
    expect(host.textContent).not.toContain("offline");
    expect(disk()).toEqual(["BB"]);
    expect(label(host)).toBe("Saved");
  } finally {
    stop();
  }
});

test("a file changed while the server was gone is not written over when it is back", async () => {
  const { host, stop } = await openSign();
  try {
    api.server.up = false;
    draw("BB");
    await sleep(700);
    api.write("sign.json", toJson(sign("AA")));
    api.server.up = true;
    FakeFeed.open[0].onopen?.();
    await sleep(700);
    expect(disk()).toEqual(["AA"]);
    expect(editor.sprite.frames[0]).toEqual(["BB"]);
    expect(editor.status).toContain("your edits are kept, and Save asks first");
    expect(label(host)).toBe("Unsaved");
  } finally {
    stop();
  }
});

test("a clean file that changed while the server was gone, or unheard, is followed", async () => {
  const { stop } = await openSign();
  try {
    api.write("sign.json", toJson(sign("AA"))); // no word of it on the feed
    theyWrote("boat.json", "AB");
    await sleep(60);
    expect(editor.sprite.frames[0]).toEqual(["AA"]);
    expect(history.undo).toBe(1);
  } finally {
    stop();
  }
});

test("a draft comes back based on what it was drawn on, so it does not save itself over a newer file", async () => {
  rememberDraft(sign("BB"), "sign.json", ROOT, "v0");
  const { host, stop } = await mountApp();
  try {
    expect(editor.sprite.frames[0]).toEqual(["BB"]);
    expect(editor.status).toContain("sign.json has changed on disk since");
    await sleep(600);
    expect(label(host)).toBe("Unsaved");
    (host.querySelector("header button.save") as HTMLButtonElement).click();
    await sleep(80);
    const buttons = [...document.querySelectorAll("button")].map((b) => b.textContent?.trim());
    expect(buttons).toContain("Overwrite");
    expect(api.disk.get("sign.json")!.text).toBe(toJson(sign("AB")));
  } finally {
    stop();
  }
});

test("a tab whose server now serves another folder saves nothing into it", async () => {
  const folder = (await servedFolder())! as Folder & { kind: "served" };
  await listSprites(folder);
  const elsewhere = { ...folder, id: "/work/other/src/sprites" };
  await expect(saveSprite(elsewhere, sign("BB"), "sign.json")).rejects.toThrow("another folder");
  expect(api.disk.get("sign.json")!.text).toBe(toJson(sign("AB")));
});

/** Answers the dialog that is open with `text`, by its button. */
async function answer(text: string) {
  const box = document.querySelector('[role="dialog"]') as HTMLElement;
  const input = box.querySelector("input") as HTMLInputElement;
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await sleep(20);
  [...box.querySelectorAll("button")].at(-1)!.click();
  await sleep(80);
}
/** Picks `label` from the menu of the row or heading that says `name`. */
async function pick(host: HTMLElement, name: string, label: string) {
  const row = [...host.querySelectorAll<HTMLElement>(".nav button")].find(
    (b) => b.querySelector(".name")?.textContent?.trim() === name,
  )!;
  row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  await sleep(30);
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    .find((b) => b.textContent?.includes(label))!
    .click();
  await sleep(40);
}

test("the open sprite moves to another folder and goes on being drawn there", async () => {
  api.write("city/sign.json", toJson(sign("AA")));
  const { host, stop } = await openSign();
  try {
    draw("BB");
    await pick(host, "sign", "Move to folder");
    await answer("city");
    expect(editor.status).toContain("city/sign.json already exists");
    expect(editor.file).toBe("sign.json");

    await pick(host, "sign", "Move to folder");
    await answer("road/signs");
    expect(editor.status).toBe("moved sign.json → road/signs/sign.json");
    expect([...api.disk.keys()].sort()).toEqual(["city/sign.json", "road/signs/sign.json"]);
    expect(disk("road/signs/sign.json")).toEqual(["BB"]);
    expect(editor.file).toBe("road/signs/sign.json");

    draw("AA");
    await sleep(600);
    expect(disk("road/signs/sign.json")).toEqual(["AA"]);
    expect(label(host)).toBe("Saved");
  } finally {
    stop();
  }
});

test("a file moved on disk is followed to where it is", async () => {
  const { host, stop } = await openSign();
  try {
    const { text } = api.disk.get("sign.json")!;
    api.disk.set("road/sign.json", api.disk.get("sign.json")!);
    api.disk.delete("sign.json");
    for (const f of FakeFeed.open) {
      f.onmessage?.({
        data: JSON.stringify({ file: "sign.json", version: null }),
      } as MessageEvent<string>);
    }
    await sleep(80);
    expect(editor.file).toBe("road/sign.json");
    expect(editor.status).toContain("sign.json is road/sign.json now");
    draw("BB");
    await sleep(600);
    expect([...api.disk.keys()]).toEqual(["road/sign.json"]);
    expect(api.disk.get("road/sign.json")!.text).not.toBe(text);
    expect(label(host)).toBe("Saved");
  } finally {
    stop();
  }
});

/** `file` moved on disk to `to`, with `rows` drawn on it there if given, and no word of it yet. */
function theyMoved(file: string, to: string, rows?: string) {
  if (rows) api.write(to, toJson(sign(rows)));
  else api.disk.set(to, api.disk.get(file)!);
  api.disk.delete(file);
}
const hear = (file: string) => {
  const version = api.disk.get(file)?.version ?? null;
  for (const f of FakeFeed.open) {
    f.onmessage?.({ data: JSON.stringify({ file, version }) } as MessageEvent<string>);
  }
};

test("a file moved and changed at once is followed, and work on it is kept", async () => {
  api.write("city/sign.json", toJson(sign("..")));
  const { host, stop } = await openSign();
  try {
    theyMoved("sign.json", "road/sign.json", "AA");
    hear("sign.json");
    await sleep(80);
    expect(editor.file).toBe("road/sign.json");
    expect(editor.sprite.frames[0]).toEqual(["AA"]);
    expect(label(host)).toBe("Saved");

    draw("BB");
    theyMoved("road/sign.json", "road/signs/sign.json", "BA");
    hear("road/sign.json");
    await sleep(700);
    expect(editor.file).toBe("road/signs/sign.json");
    expect(editor.sprite.frames[0]).toEqual(["BB"]);
    expect(label(host)).toBe("Unsaved");
    expect(disk("road/signs/sign.json")).toEqual(["BA"]);
  } finally {
    stop();
  }
});

test("a deleted file is not taken for one of its name that was there all along", async () => {
  api.write("city/sign.json", toJson(sign("AA")));
  const { stop } = await openSign();
  try {
    api.disk.delete("sign.json");
    hear("sign.json");
    await sleep(80);
    expect(editor.file).toBe("sign.json");
    expect(editor.sprite.frames[0]).toEqual(["AB"]);
    expect(editor.status).toContain("sign.json was deleted on disk");
  } finally {
    stop();
  }
});

test("a draft of a file that has moved comes back as that file, and saves itself there", async () => {
  rememberDraft(sign("BB"), "sign.json", ROOT, "v1");
  theyMoved("sign.json", "road/sign.json");
  const { host, stop } = await mountApp();
  try {
    expect(editor.file).toBe("road/sign.json");
    expect(editor.status).toContain("sign.json is road/sign.json now");
    await sleep(700);
    expect(label(host)).toBe("Saved");
    expect([...api.disk.keys()]).toEqual(["road/sign.json"]);
    expect(disk("road/sign.json")).toEqual(["BB"]);
  } finally {
    stop();
  }
});

test("a draft of a file that has moved and changed is kept, and Revert takes the file", async () => {
  rememberDraft(sign("BB"), "sign.json", ROOT, "v1");
  theyMoved("sign.json", "road/sign.json", "AA");
  const { host, stop } = await mountApp();
  try {
    expect(editor.file).toBe("road/sign.json");
    expect(editor.sprite.frames[0]).toEqual(["BB"]);
    expect(editor.status).toContain("sign.json is road/sign.json now and has changed on disk");
    await sleep(700);
    expect(label(host)).toBe("Unsaved");
    expect(disk("road/sign.json")).toEqual(["AA"]);

    [...host.querySelectorAll<HTMLElement>("header button")]
      .find((b) => b.textContent?.trim() === "Revert")!
      .click();
    await sleep(20);
    expect(editor.sprite.frames[0]).toEqual(["AA"]);
    expect(label(host)).toBe("Saved");
  } finally {
    stop();
  }
});

test("a draft is not filed under another sprite that only has its name", async () => {
  rememberDraft(sign("BB"), "sign.json", ROOT, "v1");
  api.disk.delete("sign.json");
  api.write("city/sign.json", toJson({ ...sign("AAA"), w: 3 }));
  const { host, stop } = await mountApp();
  try {
    expect(editor.file).toBe("sign.json");
    expect(editor.status).toContain("sign.json was deleted on disk");
    await sleep(700);
    expect(label(host)).toBe("Unsaved");
    expect([...api.disk.keys()]).toEqual(["city/sign.json"]);
  } finally {
    stop();
  }
});

test("the file open before a reload opens again from where it has moved to", async () => {
  rememberFile("sign.json");
  theyMoved("sign.json", "road/sign.json", "AA");
  const { host, stop } = await mountApp();
  try {
    expect(editor.file).toBe("road/sign.json");
    expect(editor.sprite.frames[0]).toEqual(["AA"]);
    expect(label(host)).toBe("Saved");
  } finally {
    stop();
  }
});

test("a sprite added from a folder's heading is saved in that folder", async () => {
  api.write("city/bar.json", toJson(sign("AA", "bar")));
  const { host, stop } = await openSign();
  try {
    await pick(host, "city", "Add a sprite");
    const box = document.querySelector('[aria-label="New sprite"]') as HTMLElement;
    expect(box.textContent).toContain("city/untitled.json");
    await answer("lamp");
    expect(editor.file).toBeNull();
    expect(editor.sprite.name).toBe("lamp");
    [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Unsaved")!.click();
    await sleep(80);
    expect(api.disk.has("city/lamp.json")).toBe(true);
    expect(editor.file).toBe("city/lamp.json");
  } finally {
    stop();
  }
});

test("many files changed at once are listed for together, not once each", async () => {
  const { stop } = await openSign();
  try {
    api.calls.length = 0;
    for (let i = 0; i < 50; i++) api.write(`road/s${i}.json`, toJson(sign("AA", `s${i}`)));
    for (let i = 0; i < 50; i++) {
      const file = `road/s${i}.json`;
      const { version } = api.disk.get(file)!;
      for (const f of FakeFeed.open) {
        f.onmessage?.({ data: JSON.stringify({ file, version }) } as MessageEvent<string>);
      }
    }
    await sleep(100);
    expect(api.calls.filter((c) => !c.file).length).toBeLessThanOrEqual(2);
    const nav = [...document.querySelectorAll(".folder")].map((b) => b.textContent);
    expect(nav.join()).toContain("50");
  } finally {
    stop();
  }
});

test("a listing from before a write that was answered first is not taken for news", async () => {
  const folder = (await servedFolder())! as Folder & { kind: "served" };
  await listSprites(folder);
  // Listed as it was, and answered only once the write has been.
  let answered = () => {};
  const held = new Promise<void>((done) => (answered = done));
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const res = await api.fetch(url, init);
    if (/files(\?|$)/.test(url)) await held;
    return res;
  });
  const late = listSprites(folder);
  await sleep(10);
  await saveSprite(folder, sign("BB"), "sign.json");
  answered();
  const { entries } = await late;
  expect(entries[0].sprite.frames[0]).toEqual(["BB"]);
  expect(folder.versions.get("sign.json")).toBe("v2");
});
