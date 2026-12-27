// Saving, against a fake folder handle.
//
// The File System Access API can't be driven from a test — but every write in
// this tool goes through one function that only needs a handle-shaped object, so
// the interesting behaviour (a rename moves rather than copies) is checkable.
import { toJson } from "dab-core";
import { expect, test } from "vitest";

import { type Folder, folderTyped, listSprites, saveSprite } from "../lib/files";

const SPRITE = {
  name: "newName",
  w: 2,
  h: 1,
  palette: { A: "#ff0000" },
  frames: [["A."]],
};

/** A directory handle backed by a Map of paths, plus a log of what was removed. */
function fakeFolder(existing: string[] = []) {
  const files = new Map<string, string>(existing.map((f) => [f, "{}"]));
  const made = new Set<string>();
  const removed: string[] = [];
  const fileAt = (name: string, at: string) => ({
    kind: "file",
    name,
    getFile: async () => new File([files.get(at) ?? ""], name),
    createWritable: async () => ({
      write: async (data: string) => void files.set(at, data),
      close: async () => {},
    }),
  });
  const dirAt = (name: string, at: string): object => ({
    kind: "directory",
    name,
    values: async function* () {
      const inside = [...files.keys()]
        .filter((f) => f.startsWith(at))
        .map((f) => f.slice(at.length));
      for (const f of inside) if (!f.includes("/")) yield fileAt(f, at + f);
      const dirs = new Set(inside.filter((f) => f.includes("/")).map((f) => f.split("/")[0]));
      for (const d of dirs) yield dirAt(d, `${at}${d}/`);
    },
    getFileHandle: async (f: string) => fileAt(f, at + f),
    getDirectoryHandle: async (d: string, { create = false } = {}) => {
      const to = `${at}${d}/`;
      if (create) made.add(to);
      else if (!made.has(to) && ![...files.keys()].some((f) => f.startsWith(to))) {
        throw new Error("no such folder");
      }
      return dirAt(d, to);
    },
    removeEntry: async (f: string) => {
      if (!files.has(at + f)) throw new Error("no such file");
      files.delete(at + f);
      removed.push(at + f);
    },
  });
  const folder = { name: "sprites", handle: dirAt("sprites", "") } as unknown as Folder;
  return { folder, files, removed };
}

test("a plain save writes the file the sprite names", async () => {
  const { folder, files, removed } = fakeFolder();
  const res = await saveSprite(folder, SPRITE, "newName.json");
  expect(res).toEqual({ file: "newName.json", removed: null });
  expect(files.get("newName.json")).toBe(toJson(SPRITE));
  expect(removed).toEqual([]);
});

test("a rename MOVES: the new file is written and the old one is gone", async () => {
  const { folder, files, removed } = fakeFolder(["oldName.json"]);
  const res = await saveSprite(folder, SPRITE, "oldName.json");
  expect(res).toEqual({ file: "newName.json", removed: "oldName.json" });
  expect(files.has("oldName.json")).toBe(false);
  expect(files.get("newName.json")).toBe(toJson(SPRITE));
  expect(removed).toEqual(["oldName.json"]);
});

test("a sprite that was never on disk is written, not moved", async () => {
  const { folder, removed } = fakeFolder();
  const res = await saveSprite(folder, SPRITE, null);
  expect(res.removed).toBe(null);
  expect(removed).toEqual([]);
});

test("if the old file cannot be removed the save still stands", async () => {
  // The write lands first, so a failed removeEntry costs a stray file and never
  // the drawing. Reported as `removed: null` so the status line does not claim a
  // clean rename that did not happen.
  const { folder, files } = fakeFolder();
  const res = await saveSprite(folder, SPRITE, "missing.json");
  expect(res).toEqual({ file: "newName.json", removed: null });
  expect(files.get("newName.json")).toBe(toJson(SPRITE));
});

test("a sprite is renamed where it is, and moved to a folder made for it", async () => {
  const { folder, files } = fakeFolder(["cars/oldName.json"]);
  expect(await saveSprite(folder, SPRITE, "cars/oldName.json")).toEqual({
    file: "cars/newName.json",
    removed: "cars/oldName.json",
  });
  expect(await saveSprite(folder, SPRITE, "cars/newName.json", "road/signs")).toEqual({
    file: "road/signs/newName.json",
    removed: "cars/newName.json",
  });
  expect([...files.keys()]).toEqual(["road/signs/newName.json"]);
  await expect(saveSprite(folder, { ...SPRITE, name: "a/b" }, null)).rejects.toThrow("cannot have");
});

test("a folder is listed with its own folders, but not other JSON in one with no sprites", async () => {
  const { folder, files } = fakeFolder(["cars/broken.json", "data/levels.json", ".git/x.json"]);
  files.set("cars/newName.json", toJson(SPRITE));
  files.set("newName.json", toJson(SPRITE));
  const { entries, problems } = await listSprites(folder);
  expect(entries.map((e) => e.file)).toEqual(["cars/newName.json", "newName.json"]);
  expect(problems.map((p) => p.file)).toEqual(["cars/broken.json"]);
});

test("a folder typed by hand is a path from the top one, or none", () => {
  expect(folderTyped(" ")).toBe("");
  expect(folderTyped("/cars / parts/")).toBe("cars/parts");
  expect(folderTyped("../cars")).toBeNull();
  expect(folderTyped("Cars/Parts/new", ["cars/parts"])).toBe("cars/parts/new");
  expect(folderTyped("car", ["cars"])).toBe("car");
});
