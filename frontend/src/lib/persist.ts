// What survives a reload: the folder you saved into, the file you had open, and
// any unsaved work.
//
// The dev server reloads the page on every edit to the editor's own source, and
// picking the sprites folder again each time — then losing the drawing that was
// in progress — is the difference between a tool you use and one you fight. A
// directory handle is structured-cloneable, so IndexedDB can hold the real
// thing; the draft is JSON in localStorage.

import { fromJson, type Side, sideOfWay, type SpriteFile, toJson, type Way } from "dab-core";

import type { Mark } from "./editor/marks.svelte";
import type { Mirrors } from "./editor/state.svelte";

const DB_NAME = "sprite-editor";
const STORE = "handles";
const FOLDER_KEY = "folder";
const FILE_KEY = "sprite-editor:file";
const DRAFT_KEY = "sprite-editor:draft";
const SAVED_KEY = "sprite-editor:saved";
const DRAFTS_KEY = "sprite-editor:drafts";

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (!("indexedDB" in globalThis)) return resolve(null);
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

function tx<T>(
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest,
): Promise<T | null> {
  return open().then(
    (db) =>
      new Promise<T | null>((resolve) => {
        if (!db) return resolve(null);
        const req = run(db.transaction(STORE, mode).objectStore(STORE));
        req.onsuccess = () => resolve(req.result as T);
        req.onerror = () => resolve(null);
      }),
  );
}

/** Remember the picked folder. The handle itself, not a path — a path would be
 *  useless, since the browser will only ever hand back access via the handle. */
export const rememberFolder = (handle: unknown): Promise<unknown> =>
  tx("readwrite", (s) => s.put(handle, FOLDER_KEY));

export const recallFolder = <T>(): Promise<T | null> => tx<T>("readonly", (s) => s.get(FOLDER_KEY));

export const forgetFolder = (): Promise<unknown> => tx("readwrite", (s) => s.delete(FOLDER_KEY));

// ---------- the open file, and unsaved work ----------

export function rememberFile(file: string | null) {
  try {
    if (file) localStorage.setItem(FILE_KEY, file);
    else localStorage.removeItem(FILE_KEY);
  } catch {
    /* private mode; the editor still works, it just forgets */
  }
}

export function recallFile(): string | null {
  try {
    return localStorage.getItem(FILE_KEY);
  } catch {
    return null;
  }
}

/**
 * The unsaved document.
 *
 * Kept separately from the file list so a reload mid-drawing comes back to the
 * drawing rather than to the last saved state — losing work to a hot reload is
 * the one failure this tool must not have.
 *
 * `folder` is the served folder it was drawn in, by its path, if any: a dev
 * server's folder is one project, and a draft from anywhere else is not its
 * work — including another project whose folder is also called `sprites`.
 * `base` is the version of the file it was drawn on, there: the file may have
 * changed by the time the draft comes back, and saving it is then a question.
 */
export function rememberDraft(
  sprite: SpriteFile,
  file: string | null,
  folder: string | null = null,
  base?: string,
) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ file, folder, base, sprite: toJson(sprite) }));
  } catch {
    /* quota or private mode — nothing to do but carry on */
  }
}

export function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
}

export function recallDraft(): Held | null {
  return recall(DRAFT_KEY);
}

/** Sprites made and never saved, each with its id and whether it was drawn on, and which is
 *  open: kept per served folder as the draft is (`""` for none), the others left alone. */
type HeldDrafts = {
  open: string | null;
  list: { id: string; changed: boolean; sprite: string; into?: string }[];
};

export function rememberDrafts(
  list: readonly { id: string; changed: boolean; sprite: SpriteFile; into: string }[],
  open: string | null,
  folder: string | null = null,
) {
  try {
    const all = JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? "{}") as Record<string, HeldDrafts>;
    const mine: HeldDrafts = {
      open,
      list: list.map((d) => ({ ...d, sprite: toJson(d.sprite) })),
    };
    if (mine.list.length) all[folder ?? ""] = mine;
    else delete all[folder ?? ""];
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(all));
  } catch {
    /* quota or private mode — the drafts last as long as the tab */
  }
}

export function recallDrafts(folder: string | null = null): {
  open: string | null;
  list: { id: string; changed: boolean; sprite: SpriteFile; into: string }[];
} {
  try {
    const all = JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? "{}") as Record<string, HeldDrafts>;
    const mine = all[folder ?? ""];
    if (!mine) return { open: null, list: [] };
    // One that no longer parses is dropped, as the draft is.
    const list = mine.list.flatMap((d) => {
      const parsed = fromJson(d.sprite);
      return "errors" in parsed ? [] : [{ into: "", ...d, sprite: parsed.sprite }];
    });
    return { open: list.some((d) => d.id === mine.open) ? mine.open : null, list };
  } catch {
    return { open: null, list: [] };
  }
}

/**
 * The document as it last stood on disk — opened or saved; in a served folder,
 * which it saves itself into, as it was when it was opened.
 *
 * Undo lives in memory, so a reload leaves the restored draft with nothing
 * behind it: the work is safely back but there is no way to decide against it.
 * A reload should not be the one gesture that makes a change permanent. Kept
 * here rather than re-read from the file so Revert works with the folder's
 * permission lapsed, which after a cold start is the normal state.
 */
export function rememberSaved(sprite: SpriteFile, file: string | null) {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify({ file, sprite: toJson(sprite) }));
    sessionStorage.setItem(SAVED_KEY, file ?? "");
  } catch {
    /* quota or private mode — Revert is then simply unavailable */
  }
}

export function forgetSaved() {
  try {
    localStorage.removeItem(SAVED_KEY);
  } catch {
    /* ignore */
  }
}

export function recallSaved(): Held | null {
  return recall(SAVED_KEY);
}

/** Whether what Revert would go back to is `file` as this tab had it before a reload, rather than
 *  as some earlier visit did. */
export function savedHere(file: string): boolean {
  try {
    return sessionStorage.getItem(SAVED_KEY) === file && savedFile() === file;
  } catch {
    return false;
  }
}

/** What Revert would go back to, named — or null if there is nothing to go back
 *  to. Reads the label only, so it can be asked on every edit without parsing a
 *  sprite to answer whether a button should be live. */
export function savedFile(): string | null {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    if (!raw) return null;
    return (JSON.parse(raw) as { file: string | null }).file ?? "the last saved state";
  } catch {
    return null;
  }
}

// ---------- the marks and the mirror ----------

/** What the editor keeps of each file beside it, by the file's folder and name: `null` for
 *  nothing. */
function keptByFile<T>(at: string) {
  const all = (): Record<string, T> => {
    try {
      return JSON.parse(localStorage.getItem(at) ?? "{}") as Record<string, T>;
    } catch {
      return {};
    }
  };
  const put = (kept: Record<string, T>) => {
    try {
      localStorage.setItem(at, JSON.stringify(kept));
    } catch {
      /* quota or private mode — it lasts as long as the tab */
    }
  };
  return {
    recall: (key: string): T | null => all()[key] ?? null,
    remember(key: string, kept: T | null) {
      const { [key]: _, ...rest } = all();
      put(kept ? { ...rest, [key]: kept } : rest);
    },
    /** What was kept of each file of `folder` that is in another of its own folders now, by its
     *  name, goes along. `files` is all there are. */
    follow(folder: string, files: readonly string[]) {
      const now = all();
      const there = new Set(files.map((f) => `${folder}/${f}`));
      const lost = Object.keys(now).filter((k) => k.startsWith(`${folder}/`) && !there.has(k));
      let moved = false;
      for (const key of lost) {
        const name = key.slice(key.lastIndexOf("/"));
        const to = [...there].filter((k) => k.endsWith(name));
        if (to.length !== 1 || now[to[0]]) continue;
        now[to[0]] = now[key];
        delete now[key];
        moved = true;
      }
      if (moved) put(now);
    },
  };
}

const marksByFile = keptByFile<(Mark & { way?: Way })[]>("sprite-editor:marks");
export const keptMarks = {
  ...marksByFile,
  /** Up to 0.2.8 a mark was kept by the way its slices went. */
  recall: (key: string): Mark[] | null =>
    marksByFile
      .recall(key)
      ?.map(({ way, ...m }) => ({ ...m, side: m.side ?? sideOfWay(way ?? "back") })) ?? null,
};
export const keptMirrors = keptByFile<Mirrors>("sprite-editor:mirrors");
export const keptSides = keptByFile<Side>("sprite-editor:sides");

// ---------- the workbench ----------

/**
 * How you like the desk: tool, toggles, speeds, backdrops. Global, one blob —
 * unlike the draft these are not document state, so opening file B keeps them
 * and a reload hands back your desk along with your drawing.
 *
 * What is deliberately NOT here: zoom/pan (auto-fit is the right answer after a
 * reload), selection, variant and animation (per-document — they reset with it).
 */
export type Prefs = {
  tool?: string;
  onion?: boolean;
  neighbours?: boolean;
  through?: boolean;
  grid?: boolean;
  tile?: boolean;
  fps?: number;
  brush?: Record<string, number>;
  other?: Record<string, boolean>;
  pixelPerfect?: boolean;
  rightDraws?: boolean;
  backdrop?: string;
  theme?: "auto" | "dark" | "light";
  /** The help dialog opens itself once, on a first visit. */
  seenHelp?: boolean;
};

const PREFS_KEY = "sprite-editor:prefs";

export function rememberPrefs(patch: Prefs) {
  try {
    const held = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Prefs;
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...held, ...patch }));
  } catch {
    /* private mode; the desk resets, the work does not */
  }
}

export function recallPrefs(): Prefs {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Prefs;
  } catch {
    return {};
  }
}

type Held = {
  file: string | null;
  folder?: string | null;
  base?: string;
  sprite: SpriteFile;
};

function recall(key: string): Held | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const held = JSON.parse(raw) as Omit<Held, "sprite"> & { sprite: string };
    const parsed = fromJson(held.sprite);
    // One that no longer parses is dropped rather than resurrected: the format
    // may have moved on since it was written.
    if ("errors" in parsed) return null;
    return { ...held, folder: held.folder ?? null, sprite: parsed.sprite };
  } catch {
    return null;
  }
}
