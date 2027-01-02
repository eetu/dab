import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { fromJson, recutSlices, type SpriteFile, toJson } from "dab-core";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { createServer } from "../src/server";
import { Store } from "../src/store";
import { ruled } from "../src/text";

let root: string;
let client: Client;
let store: Store;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "dab-mcp-"));
  const [a, b] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "test", version: "0" });
  store = await Store.open(root);
  await Promise.all([createServer(store).connect(a), client.connect(b)]);
});

afterEach(async () => {
  await client.close();
  await rm(root, { recursive: true, force: true });
});

type Content = { type: string; text?: string; data?: string };

async function call(name: string, args: Record<string, unknown> = {}) {
  const r = await client.callTool({ name, arguments: args });
  const content = r.content as Content[];
  const text = content.flatMap((c) => (c.type === "text" ? [c.text!] : [])).join("\n");
  return { text, error: !!r.isError, content };
}

/** The version a result ends on: a read's, or a write's new one. */
const versionIn = (text: string) => [...text.matchAll(/\b([0-9a-f]{12})\b/g)].at(-1)![1];

const put = (name: string, s: SpriteFile) => writeFile(path.join(root, `${name}.json`), toJson(s));
const disk = async (name: string) => {
  const read = fromJson(await readFile(path.join(root, `${name}.json`), "utf8"));
  if ("errors" in read) throw new Error(read.errors.join("; "));
  return read.sprite;
};

const PAL = { A: "#ff0000", B: "#0000ff" };

describe("the dab MCP server", () => {
  test("drawn with `mirror`, it goes on the other half too, and a letter there stays", async () => {
    const flank = (letter: string) => ({ frames: [["....", `A${letter}AA`]] });
    await put("van", {
      ...{ name: "van", w: 4, h: 2, palette: PAL, ...flank("A") },
      slices: [flank("A"), flank("B")],
    });
    let v = versionIn((await call("read_sprite", { file: "van" })).text);
    const at = { file: "van", frame: 0, mirror: ["front-back"] };
    const set = await call("set_pixels", { ...at, version: v, pixels: [[3, 0, "B"]] });
    expect(set.text).toContain("mirrored: 1 cells, on #2");
    v = versionIn(set.text);
    const fill = { shape: "fill", x0: 0, y0: 1, ch: "." };
    const back = await call("draw", { ...at, ...fill, version: v, node: "#2" });
    expect(back.text).toContain("mirrored: 1 cells, on its own grid");
    const van = await disk("van");
    expect([van.frames, ...van.slices!.map((s) => s.frames)].map(([f]) => f)).toEqual([
      ["...B", ".AAA"],
      ["....", "AAAA"],
      ["...B", ".BAA"],
    ]);
    await put("flat", { name: "flat", w: 2, h: 1, palette: PAL, frames: [["AB"]] });
    v = versionIn((await call("read_sprite", { file: "flat" })).text);
    const no = await call("set_pixels", { ...at, file: "flat", version: v, pixels: [[0, 0, "B"]] });
    expect(no.error).toBe(true);
    expect(no.text).toContain("no front-back halves; it has left-right");
  });

  test("a sprite made, drawn on and read back is the file on disk, written by core", async () => {
    const made = await call("create_sprite", { file: "sign", w: 4, h: 3, palette: PAL });
    expect(made.error).toBe(false);
    let v = versionIn(made.text);

    const drawn = await call("put_rows", {
      file: "sign",
      version: v,
      frame: 0,
      x: 1,
      y: 1,
      rows: ["AB", "BA"],
    });
    expect(drawn.text).toContain("4 on frame 0");
    v = versionIn(drawn.text);
    const filled = await call("draw", {
      file: "sign",
      version: v,
      frame: 0,
      shape: "line",
      x0: 0,
      y0: 0,
      x1: 3,
      y1: 0,
      ch: "A",
    });
    v = versionIn(filled.text);

    expect((await disk("sign")).frames[0]).toEqual(["AAAA", ".AB.", ".BA."]);
    // One frame row per line — the writer's, not JSON.stringify's.
    expect(await readFile(path.join(root, "sign.json"), "utf8")).toContain('      "AAAA",\n');

    const read = await call("read_frame", { file: "sign", frames: [0], plain: true });
    expect(read.text).toContain(`version ${v}`);
    expect(read.text).toContain("AAAA\n.AB.\n.BA.");
  });

  test("a write against a version someone has since saved over is refused, and changes nothing", async () => {
    await put("sign", { name: "sign", w: 2, h: 1, palette: PAL, frames: [["AB"]] });
    const v = versionIn((await call("read_sprite", { file: "sign" })).text);

    // The person saves in the editor.
    await put("sign", { name: "sign", w: 2, h: 1, palette: PAL, frames: [["BB"]] });
    const stale = await call("set_pixels", {
      file: "sign",
      version: v,
      frame: 0,
      pixels: [[0, 0, "A"]],
    });
    expect(stale.error).toBe(true);
    expect(stale.text).toMatch(/changed on disk since version \w+ .*Read it again/s);
    expect((await disk("sign")).frames[0]).toEqual(["BB"]);

    const fresh = versionIn((await call("read_sprite", { file: "sign" })).text);
    const ok = await call("set_pixels", {
      file: "sign",
      version: fresh,
      frame: 0,
      pixels: [[0, 0, "A"]],
    });
    expect(ok.error).toBe(false);
    expect((await disk("sign")).frames[0]).toEqual(["AB"]);
  });

  test("what was read is still there to compare with after the editor has saved a hundred times", async () => {
    const sign = (row: string) => ({ name: "sign", w: 2, h: 1, palette: PAL, frames: [[row]] });
    await put("sign", sign("AB"));
    const read = versionIn((await call("read_sprite", { file: "sign" })).text);
    const editor = store.another();
    let v = read;
    for (let i = 0; i < 100; i++)
      v = (await editor.save("sign", v, sign(i % 2 ? "AA" : "BB"))).version;
    expect((await call("diff", { file: "sign", from: read })).text).toContain("B→A 1");
  });

  test("of two writes based on one version, one is refused", async () => {
    const sign = (row: string) => ({ name: "sign", w: 2, h: 1, palette: PAL, frames: [[row]] });
    await put("sign", sign("AB"));
    const { version } = await store.load("sign");
    const both = await Promise.allSettled([
      store.save("sign", version, sign("AA")),
      store.another().save("sign", version, sign("BB")),
    ]);
    expect(both.map((x) => x.status)).toEqual(["fulfilled", "rejected"]);
    expect((await disk("sign")).frames[0]).toEqual(["AA"]);
  });

  test("a new folder is not made through a link that leads out", async () => {
    const out = await mkdtemp(path.join(tmpdir(), "dab-out-"));
    await symlink(out, path.join(root, "link"));
    const made = await call("create_sprite", { file: "link/new/x", w: 1, h: 1 });
    expect(made.text).toContain("leads outside");
    expect(await readdir(out)).toEqual([]);
    await rm(out, { recursive: true });
  });

  test("nothing outside the folder can be named", async () => {
    const out = await call("read_sprite", { file: "../elsewhere" });
    expect(out.error).toBe(true);
    expect(out.text).toContain("outside the sprite folder");
  });

  test("refusals say where and what to do", async () => {
    await put("sign", { name: "sign", w: 2, h: 1, palette: PAL, frames: [["AB"]] });
    const v = versionIn((await call("read_sprite", { file: "sign" })).text);
    const colour = await call("set_pixels", {
      file: "sign",
      version: v,
      frame: 0,
      pixels: [[0, 0, "Z"]],
    });
    expect(colour.text).toContain(
      `"Z" is not in sign.json's palette (AB, and . for nothing); add it with the palette tool first`,
    );
    const frame = await call("set_pixels", {
      file: "sign",
      version: v,
      frame: 3,
      pixels: [[0, 0, "A"]],
    });
    expect(frame.text).toContain("frame 3 is out of range: sign.json has 1 frame, 0–0");
    const part = await call("read_frame", { file: "sign", node: "door", frames: [0] });
    expect(part.text).toContain("sign.json has no part door; it has none");

    // Some cells off the grid: the rest land and the miss is reported.
    const edge = await call("set_pixels", {
      file: "sign",
      version: v,
      frame: 0,
      pixels: [
        [1, 0, "A"],
        [5, 0, "A"],
      ],
    });
    expect(edge.text).toContain("1 cell was off the 2×1 (x 0–1, y 0–0) grid and skipped: (5,0)");
    expect((await disk("sign")).frames[0]).toEqual(["AA"]);
  });

  test("a part is addressed by path; a borrowed one points at its own file", async () => {
    await put("wheel", { name: "wheel", w: 1, h: 1, palette: PAL, frames: [["B"]] });
    await put("car", {
      name: "car",
      w: 4,
      h: 2,
      palette: PAL,
      frames: [["AAAA", "...."]],
      parts: [
        { name: "door", x: 1, y: 0, w: 2, h: 1, palette: PAL, frames: [[".."]] },
        { name: "wheel", x: 0, y: 1, use: "wheel" },
      ],
    });
    const outline = await call("read_sprite", { file: "car" });
    expect(outline.text).toContain("door at 1,0: 2×1, 1 frame");
    expect(outline.text).toContain("wheel at 0,1: borrows wheel.json, 1×1");
    const v = versionIn(outline.text);

    const door = await call("put_rows", {
      file: "car",
      version: v,
      node: "door",
      frame: 0,
      rows: ["BB"],
    });
    expect(door.text).toContain("car.json › door");
    const sprite = await disk("car");
    expect(sprite.frames[0]).toEqual(["AAAA", "...."]);
    expect(sprite.parts?.[0]).toMatchObject({ frames: [["BB"]] });

    const wheel = await call("read_frame", { file: "car", node: "wheel", frames: [0] });
    expect(wheel.text).toContain("car.json › wheel borrows wheel.json — edit that file instead");

    const moved = await call("move_part", {
      file: "car",
      version: versionIn(door.text),
      part: "wheel",
      x: 3,
    });
    expect(moved.text).toContain("wheel moved to 3,1");

    const back = await call("order_part", {
      file: "car",
      version: versionIn(moved.text),
      part: "wheel",
      to: "back",
    });
    expect(back.text).toContain("drawn: wheel, (its own grid), door");
    expect((await disk("car")).parts?.map((p) => [p.name, !!p.behind])).toEqual([
      ["wheel", true],
      ["door", false],
    ]);
    const listed = await call("read_sprite", { file: "car" });
    expect(listed.text).toMatch(/ {2}wheel at 3,1: .*\(behind\)\n {2}\(its own grid\)\n {2}door/);
    const lost = await call("order_part", {
      file: "car",
      version: versionIn(listed.text),
      part: "hood",
      to: "front",
    });
    expect(lost.text).toContain("has no part hood; its parts: wheel, door");
  });

  test("a part borrows from another folder, unless one by that name is beside it", async () => {
    const wheel = (w: number) => ({
      name: "wheel",
      w,
      h: 1,
      palette: PAL,
      frames: [["B".repeat(w)]],
    });
    const car = {
      name: "car",
      w: 4,
      h: 1,
      palette: PAL,
      frames: [["AAAA"]],
      parts: [{ name: "wheel", x: 0, y: 0, use: "wheel" }],
    };
    expect((await call("create_sprite", { file: "parts/wheel", w: 1, h: 1 })).error).toBe(false);
    await put("parts/wheel", wheel(2));
    await call("create_sprite", { file: "cars/car", w: 4, h: 1 });
    await put("cars/car", car);
    expect((await call("read_sprite", { file: "cars/car" })).text).toContain(
      "borrows wheel.json, 2×1",
    );
    await put("cars/wheel", wheel(3));
    expect((await call("read_sprite", { file: "cars/car" })).text).toContain(
      "borrows wheel.json, 3×1",
    );
  });

  test("a frame edit named on a level is the sprite's, and the levels stay in step", async () => {
    await put("deer", { name: "deer", w: 2, h: 2, palette: PAL, frames: [["AB", "BA"]] });
    let v = versionIn((await call("read_sprite", { file: "deer" })).text);
    const level = await call("level", {
      file: "deer",
      version: v,
      op: "derive",
      name: "far",
      w: 1,
      h: 1,
    });
    expect(level.text).toContain("levels: @far 1×1");
    v = versionIn(level.text);
    const added = await call("frames", {
      file: "deer",
      version: v,
      node: "@far",
      op: "duplicate",
      index: 0,
    });
    expect(added.text).toContain("this went to the sprite");
    const s = await disk("deer");
    expect(s.frames).toHaveLength(2);
    expect(s.levels?.[0].frames).toHaveLength(2);
  });

  test("the deer case: the person paints spots on frame 0, and they are carried along the walk", async () => {
    const DEER = { B: "#8a5a34", L: "#6a4426", W: "#f0e8dc" };
    const walk = [
      [
        "............",
        "..BBBBBB....",
        "..BBBBBB....",
        "..B....B....",
        "..L....L....",
        "............",
      ],
      [
        "............",
        "............",
        "..BBBBBB....",
        "..BBBBBB....",
        "..B....B....",
        "..L....L....",
      ],
      [
        "............",
        "...BBBBBB...",
        "...BBBBBB...",
        "...B....B...",
        "...L....L...",
        "............",
      ],
      [
        "............",
        "..BBBBBB....",
        "..BBBBLB....",
        "..B....B....",
        "..L....L....",
        "............",
      ],
    ];
    await put("deer", { name: "deer", w: 12, h: 6, palette: DEER, frames: walk });
    const seen = versionIn((await call("read_sprite", { file: "deer" })).text);

    // The person, in the editor: two spots on the shoulder of frame 0, saved.
    const spotted = [
      "............",
      "..BBBBWB....",
      "..BBBBWB....",
      "..B....B....",
      "..L....L....",
      "............",
    ];
    await put("deer", {
      name: "deer",
      w: 12,
      h: 6,
      palette: DEER,
      frames: [spotted, ...walk.slice(1)],
    });

    const diff = await call("diff", { file: "deer", from: seen });
    expect(diff.text).toContain("cells changed: 2 on frame 0");
    expect(diff.text).toContain("frame 0: 2 cells, x 5–7, y 0–3");
    expect(diff.text).toMatch(/before:[\s\S]*BBB[\s\S]*after:[\s\S]*BWB/);

    const now = versionIn((await call("read_sprite", { file: "deer" })).text);
    const carried = await call("carry", {
      file: "deer",
      version: now,
      from: seen,
      frame: 0,
      to: [{ frame: 1 }, { frame: 2 }, { frame: 3 }],
    });
    expect(carried.text).toContain("frame 1 at (0,1), found");
    expect(carried.text).toContain("frame 2 at (1,0), found");
    expect(carried.text).toContain("frame 3 at (0,0)");
    expect(carried.text).toContain("1 where the frame has moved on — (6,2) has L, not B");
    const s = await disk("deer");
    expect(s.frames[1][2]).toBe("..BBBBWB....");
    expect(s.frames[2][1]).toBe("...BBBBWB...");
    expect(s.frames[3].slice(1, 3)).toEqual(["..BBBBWB....", "..BBBBLB...."]);
  });

  test("diff and carry measure from a version this server has seen, and say so when not", async () => {
    await put("sign", { name: "sign", w: 2, h: 1, palette: PAL, frames: [["AB"]] });
    const unseen = await call("diff", { file: "sign", from: "0123456789ab" });
    expect(unseen.error).toBe(true);
    expect(unseen.text).toContain("is not one this server has seen");
  });

  // Two high, two across, three deep: a corner of the middle slice was painted B.
  const BLOCK: SpriteFile = {
    ...{ name: "block", w: 2, h: 2, palette: PAL, frames: [["AA", "AA"]] },
    slices: [{ frames: [["AA", "AA"]] }, { frames: [["AA", "AA"]] }],
  };
  const PAINTED = {
    ...BLOCK,
    slices: [{ frames: [["AB", "AA"]] }, { frames: [["AA", "AA"]] }],
  };

  test("a diff goes into the slices, and says what became what", async () => {
    await put("block", BLOCK);
    const seen = versionIn((await call("read_sprite", { file: "block" })).text);
    await put("block", PAINTED);
    const { text } = await call("diff", { file: "block", from: seen });
    expect(text).toMatch(/#1:\s+frame 0: 1 cell, x 0–1, y 0–1 \(A→B 1\)/);
    expect(text).not.toContain("#2");
  });

  test("a diff across another cut is of the same places, not of the grids", async () => {
    await put("block", BLOCK);
    const seen = versionIn((await call("read_sprite", { file: "block" })).text);
    await put("block", recutSlices(PAINTED, "down"));
    const { text } = await call("diff", { file: "block", from: seen });
    expect(text).toContain("cut back → down");
    expect(text).toContain("cells changed: 1 on frame 0");
    expect(text).not.toContain("size");
    expect(text).not.toContain("#1");
  });

  describe("parts in depth", () => {
    /** Two across, one high and two deep, the near half red. */
    const SEAT: SpriteFile = {
      ...{ name: "seat", w: 2, h: 1, palette: PAL, frames: [["A."]] },
      slices: [{ frames: [["BB"]] }],
    };
    const empty = [".....", "....."];
    const CAR: SpriteFile = {
      ...{ name: "car", w: 5, h: 2, palette: { C: "#00ff00" }, frames: [empty] },
      slices: Array.from({ length: 3 }, () => ({ frames: [["C....", "CCCCC"]] })),
    };
    let v: string;
    const edit = async (tool: string, args: Record<string, unknown>) => {
      const done = await call(tool, { file: "car", version: v, ...args });
      if (!done.error) v = versionIn(done.text);
      return done;
    };
    beforeEach(async () => {
      await put("seat", SEAT);
      await put("car", CAR);
      v = versionIn((await call("read_sprite", { file: "car" })).text);
    });

    test("one put on a slice begins there, and is moved deeper and mirrored", async () => {
      const add = { op: "add", use: "seat", name: "seat_l", x: 2, y: 0 };
      expect((await edit("part", { ...add, node: "#1" })).text).toContain("new part is seat_l");
      expect((await disk("car")).parts).toEqual([
        { name: "seat_l", x: 2, y: 0, z: 1, use: "seat" },
      ]);
      expect((await call("read_sprite", { file: "car" })).text).toContain(
        "seat_l at 2,0 on 1–2: borrows seat.json, 2×1",
      );
      const moved = await edit("move_part", { part: "seat_l", dz: 1, flip: "d" });
      expect(moved.text).toContain("seat_l moved to 2,0 on slice 2");
      expect(moved.text).toContain("seat_l flip d");
      await edit("move_part", { part: "seat_l", z: 0, flip: "" });
      expect((await disk("car")).parts).toEqual([{ name: "seat_l", x: 2, y: 0, use: "seat" }]);
      expect((await edit("part", { ...add, node: "#9" })).text).toContain("no slice #9");
    });

    test("one lifted from a slice leaves it and begins there", async () => {
      await edit("part", { op: "lift", name: "sill", node: "#2", x: 1, y: 1, w: 2, h: 1 });
      const car = await disk("car");
      expect(car.parts).toMatchObject([
        { name: "sill", x: 1, y: 1, z: 2, w: 2, h: 1, frames: [["CC"]] },
      ]);
      expect(car.slices!.map((l) => l.frames[0][1])).toEqual(["CCCCC", "C..CC", "CCCCC"]);
    });

    test("the sprite is cut another way with its parts, in a batch that adds them too", async () => {
      const ops = [
        { tool: "part", args: { op: "add", use: "seat", x: 2, y: 0, node: "#1" } },
        { tool: "slice", args: { op: "recut", stack: "down" } },
      ];
      const before = v;
      expect((await edit("batch", { ops })).error).toBe(false);
      const car = await disk("car");
      // From above its first row is the back: the seat's far slice is a row before its near one.
      expect([car.stack, car.parts]).toEqual(["down", [{ name: "seat", x: 2, y: 1, use: "seat" }]]);
      const diff = await call("diff", { file: "car", from: before });
      expect(diff.text).toContain("cut back → down; compared as it is cut now");
    });

    test("a slice is rendered with what the parts have there", async () => {
      await edit("part", { op: "add", use: "seat", x: 2, y: 0, node: "#1" });
      const shown = [];
      for (const node of [undefined, "#1", "#2", "#3"]) {
        const at = { file: "car", node, x: 2, y: 0, w: 1, h: 1, size: 64, backdrop: "none" };
        const { content } = await call("render", at);
        shown.push(content.find((c) => c.type === "image")!.data);
      }
      const [none, red, blue, behind] = shown;
      expect([none === behind, new Set([none, red, blue]).size]).toEqual([true, 3]);
    });
  });

  test("a diff can be from what git has, which no server need have seen", async () => {
    await put("block", BLOCK);
    expect((await call("diff", { file: "block", from: "committed" })).text).toContain(
      "is not committed",
    );
    const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
    git("init");
    git("add", ".");
    git("-c", "user.name=t", "-c", "user.email=t@localhost", "commit", "--no-gpg-sign", "-m", "a");
    await put("block", PAINTED);
    const { text } = await call("diff", { file: "block", from: "committed" });
    expect(text).toContain("(A→B 1)");
  });

  test("mirror draws one side from the other, or only what was drawn there since", async () => {
    await put("block", BLOCK);
    const seen = versionIn((await call("read_sprite", { file: "block" })).text);
    const front = {
      frames: [["BA", "AA"]],
      slices: [BLOCK.slices![0], { frames: [["AA", "AB"]] }],
    };
    await put("block", { ...BLOCK, ...front });
    const v = versionIn((await call("read_sprite", { file: "block" })).text);
    const none = await call("mirror", { file: "block", version: v, from: "front", node: "#1" });
    expect(none.text).toContain("pass slices [1]");

    const some = await call("mirror", { file: "block", version: v, from: "front", since: seen });
    expect(some.text).toContain("1 cells of the back drawn from the front, 1 of them over");
    expect(some.text).toContain("1 only the back has had drawn since are left");
    expect((await disk("block")).slices?.[1].frames).toEqual([["BA", "AB"]]);

    const all = { file: "block", version: versionIn(some.text), from: "front" };
    await call("batch", { ...all, ops: [{ tool: "mirror", args: { from: "front" } }] });
    expect((await disk("block")).slices?.[1].frames).toEqual([["BA", "AA"]]);
  });

  test("a flip takes the slices with it", async () => {
    await put("block", PAINTED);
    const v = versionIn((await call("read_sprite", { file: "block" })).text);
    await call("transform", { file: "block", version: v, op: "flip", axis: "h" });
    expect((await disk("block")).slices?.[0].frames).toEqual([["BA", "AA"]]);
  });

  test("slices are put in another order, the grid among them, and lines go through them all", async () => {
    await put("block", { ...PAINTED, front: "face" });
    let v = versionIn((await call("read_sprite", { file: "block" })).text);
    const edit = async (tool: string, args: Record<string, unknown>) => {
      const done = await call(tool, { file: "block", version: v, ...args });
      if (!done.error) v = versionIn(done.text);
      return done;
    };
    const seen = async () => {
      const s = await disk("block");
      return [s, ...s.slices!].map(({ frames }) => frames[0].join("/"));
    };
    expect((await call("read_sprite", { file: "block" })).text).toContain("0 face, #1, #2");
    await edit("slice", { op: "move", n: 0, to: 2 });
    expect(await seen()).toEqual(["AB/AA", "AA/AA", "AA/AA"]);
    expect((await disk("block")).slices![1].name).toBe("face");
    await edit("slice", { op: "add", after: -1, blank: true });
    expect(await seen()).toEqual(["../..", "AB/AA", "AA/AA", "AA/AA"]);
    await edit("slice", { op: "remove", n: 0 });
    await edit("slice", { op: "rename", n: 0, name: "tread" });
    expect((await disk("block")).front).toBe("tread");
    expect((await edit("slice", { op: "move", n: 0, to: 3 })).text).toContain("no slice 3");
    expect((await edit("slice", { op: "remove", n: 3 })).text).toContain("its slices: 0–2");
    expect((await edit("slice", { op: "add", after: 9 })).text).toContain("no slice 9");

    await edit("transform", { op: "add", line: "row", at: 1 });
    await edit("transform", { op: "add", line: "column", at: 0, like: 1 });
    expect(await seen()).toEqual(["BAB/.../AAA", "AAA/.../AAA", "AAA/.../AAA"]);
    await edit("transform", { op: "remove", line: "row", at: 1 });
    expect((await edit("transform", { op: "remove", line: "row", at: 2 })).text).toContain(
      "has rows 0–1",
    );
    expect((await edit("transform", { op: "add", line: "row", at: 0, like: 5 })).text).toContain(
      "`like` is one of them, and `at` may also be 2",
    );
    const one = await edit("transform", { op: "add", line: "row", at: 0, node: "#1" });
    expect(one.text).toContain("leave out `node`");
  });

  test("a batch is one write: one version in, one out, however many ops", async () => {
    await put("ship", { name: "ship", w: 4, h: 1, palette: PAL, frames: [["AABB"]] });
    const v = versionIn((await call("read_sprite", { file: "ship" })).text);
    const done = await call("batch", {
      file: "ship",
      version: v,
      ops: [
        { tool: "palette", args: { op: "add", ch: "C", hex: "#00ff00" } },
        { tool: "set_pixels", args: { frame: 0, pixels: [[0, 0, "C"]] } },
        { tool: "part", args: { op: "lift", name: "rear", x: 2, y: 0, w: 2, h: 1 } },
      ],
    });
    expect(done.error).toBe(false);
    expect(done.text).toMatch(/version \w+ → \w+, 3 ops in one write/);
    expect(done.text).toContain("3. part ship.json: ");
    const s = await disk("ship");
    expect(s.frames[0]).toEqual(["CA.."]);
    expect(s.parts?.[0]).toMatchObject({ name: "rear", frames: [["BB"]] });
    // One write: the version moved once, from the one quoted to the one now on disk.
    expect(versionIn(done.text)).toBe(
      versionIn((await call("read_sprite", { file: "ship" })).text),
    );
  });

  test("a batch is all or nothing, and says which op was refused", async () => {
    await put("ship", { name: "ship", w: 2, h: 1, palette: PAL, frames: [["AB"]] });
    const v = versionIn((await call("read_sprite", { file: "ship" })).text);
    const refused = await call("batch", {
      file: "ship",
      version: v,
      ops: [
        { tool: "set_pixels", args: { frame: 0, pixels: [[0, 0, "B"]] } },
        { tool: "set_pixels", args: { frame: 0, pixels: [[1, 0, "Z"]] } },
      ],
    });
    expect(refused.error).toBe(true);
    expect(refused.text).toContain("op 2 (set_pixels)");
    expect(refused.text).toContain("nothing was written");
    expect((await disk("ship")).frames[0]).toEqual(["AB"]);

    const notAWrite = await call("batch", {
      file: "ship",
      version: v,
      ops: [{ tool: "render", args: {} }],
    });
    expect(notAWrite.text).toContain("op 1 (render) is not a write tool");
  });

  test("a piece drawn in place is lifted into a part of its own, and parts come and go", async () => {
    await put("ship", {
      name: "ship",
      w: 4,
      h: 2,
      palette: PAL,
      frames: [
        ["AABB", "AABB"],
        ["AAB.", "AABB"],
      ],
    });
    let v = versionIn((await call("read_sprite", { file: "ship" })).text);
    // Only B — the fin — out of the rear half, from both frames.
    const lifted = await call("part", {
      file: "ship",
      version: v,
      op: "lift",
      name: "fin",
      x: 2,
      y: 0,
      w: 2,
      h: 2,
      chars: "B",
    });
    expect(lifted.text).toContain("the new part is fin");
    let s = await disk("ship");
    expect(s.frames).toEqual([
      ["AA..", "AA.."],
      ["AA..", "AA.."],
    ]);
    expect(s.parts?.[0]).toMatchObject({
      name: "fin",
      x: 2,
      y: 0,
      frames: [
        ["BB", "BB"],
        ["B.", "BB"],
      ],
    });

    v = versionIn(lifted.text);
    const added = await call("part", {
      file: "ship",
      version: v,
      op: "add",
      name: "fin",
      w: 1,
      h: 1,
    });
    expect(added.text).toContain("the new part is fin2");
    v = versionIn(added.text);
    const gone = await call("part", { file: "ship", version: v, node: "fin2", op: "remove" });
    expect(gone.error).toBe(false);
    s = await disk("ship");
    expect(s.parts?.map((p) => p.name)).toEqual(["fin"]);

    const nothing = await call("part", {
      file: "ship",
      version: versionIn(gone.text),
      op: "lift",
      name: "x",
      x: 0,
      y: 0,
      w: 2,
      h: 2,
      chars: "B",
    });
    expect(nothing.text).toContain("nothing is drawn there in ship.json to lift in B");
  });

  test("palette edits follow through variants and report the key they used", async () => {
    await put("sign", { name: "sign", w: 2, h: 1, palette: PAL, frames: [["AB"]] });
    let v = versionIn((await call("read_sprite", { file: "sign" })).text);
    const added = await call("palette", { file: "sign", version: v, op: "add", hex: "#00ff00" });
    expect(added.text).toContain("the new colour's key is C");
    v = versionIn(added.text);
    const night = await call("palette", {
      file: "sign",
      version: v,
      op: "set",
      ch: "A",
      hex: "#110000",
      variant: "night",
    });
    v = versionIn(night.text);
    const gone = await call("palette", { file: "sign", version: v, op: "remove", ch: "A" });
    expect(gone.text).toContain("palette lost A");
    const s = await disk("sign");
    expect(s.frames[0]).toEqual([".B"]);
    expect(s.variants).toEqual({ night: {} });
  });

  test("a colour is replaced wherever it is drawn, or filled over on one frame", async () => {
    const frames = [["A.A", "B.."], ["AAA", "..."]]; // prettier-ignore
    await put("sign", { name: "sign", w: 3, h: 2, palette: PAL, frames });
    const write = async (tool: string, args: object) => {
      const v = versionIn((await call("read_sprite", { file: "sign" })).text);
      return call(tool, { file: "sign", version: v, ...args });
    };
    const fill = { frame: 0, shape: "fill", x0: 0, y0: 0, ch: "B" };
    expect((await write("draw", { ...fill, all: true })).error).toBe(false);
    expect((await disk("sign")).frames).toEqual([["B.B", "B.."], frames[1]]);
    expect((await write("palette", { op: "replace", ch: "B", to: "A" })).error).toBe(false);
    expect((await disk("sign")).frames).toEqual([["A.A", "A.."], frames[1]]);
    const again = await write("palette", { op: "replace", ch: "B", to: "A" });
    expect([again.error, again.text]).toEqual([true, expect.stringContaining("has no B drawn")]);
  });

  describe("decals", () => {
    /** A hull two slices deep with a hole in it, and a variant that is to rust. */
    const hull = (): SpriteFile => ({
      ...{ name: "hull", w: 4, h: 2, palette: PAL, variants: { rusted: { A: "#777777" } } },
      frames: [["AAAA", "AB.A"]],
      slices: [{ frames: [["AAAA", "AAAA"]] }],
    });
    const at = { file: "hull", frame: 0, variant: "rusted" };
    let v: string;
    const write = async (name: string, args: Record<string, unknown>) => {
      const r = await call(name, { ...at, version: v, ...args });
      if (!r.error) v = versionIn(r.text);
      return r;
    };
    beforeEach(async () => {
      await put("hull", hull());
      v = versionIn((await call("read_sprite", { file: "hull" })).text);
    });

    test("are drawn in a colour of the variant's own, on it alone", async () => {
      const added = await write("palette", { op: "add", ch: "r", hex: "#aa5500" });
      expect(added.error).toBe(false);
      const drawn = await write("set_pixels", {
        pixels: [
          [0, 0, "r"],
          [2, 1, "r"],
        ],
      });
      expect(drawn.text).toContain("hull.json in rusted: version");
      expect(drawn.text).toContain("1 cell was where nothing is drawn, and skipped");
      expect(drawn.text).toContain("decals: 1 cells in rusted");
      const hole = await write("set_pixels", { pixels: [[2, 1, "r"]] });
      expect(hole.error).toBe(true);
      expect(hole.text).toContain("decals go only on what is");
      await write("put_rows", { node: "#1", rows: ["..rr"], matte: true });
      const s = await disk("hull");
      expect(s.palette).toEqual(PAL);
      expect(s.variants).toEqual({ rusted: { A: "#777777", r: "#aa5500" } });
      expect([s.frames, s.slices![0].frames]).toEqual([hull().frames, hull().slices![0].frames]);
      expect(s.decals).toEqual({ rusted: [["r...", "...."]] });
      expect(s.slices![0].decals).toEqual({ rusted: [["..rr", "...."]] });

      const outline = await call("read_sprite", { file: "hull" });
      expect(outline.text).toContain(
        "variant rusted: A #777777; its own r #aa5500; 3 cells of decals",
      );
      const read = { file: "hull", node: "#1", frames: [0], plain: true };
      const own = await call("read_frame", { ...read, variant: "rusted" });
      expect(own.text).toContain("..rr\n....");
      expect(own.text).toContain("r #aa5500");
      expect((await call("read_frame", read)).text).toContain("AAAA\nAAAA");
    });

    test("fill what is seen, on both halves, and come off with `.`", async () => {
      await write("set_pixels", { pixels: [[1, 0, "B"]] });
      await write("draw", { shape: "fill", x0: 2, y0: 0, ch: "B", mirror: ["left-right"] });
      // Three cells round the corner; of their mirror images, the one under a decal stays.
      expect((await disk("hull")).decals).toEqual({ rusted: [["BBBB", "B..B"]] });
      const off = await write("put_rows", { rows: ["....", "...."] });
      expect(off.text).toContain("decals: none");
      expect(await disk("hull")).toEqual(hull());
    });

    test("go with their colour and their variant, and are told of in a diff", async () => {
      await write("palette", { op: "add", hex: "#aa5500" });
      const since = v;
      const key = Object.keys((await disk("hull")).variants!.rusted).at(-1)!;
      await write("set_pixels", { pixels: [[0, 0, key]] });
      const told = await call("diff", { file: "hull", from: since });
      expect(told.text).toContain("decals: 1 cells in rusted");
      expect(told.text).toContain(`decals of rusted, frame 0: 1 cell, x 0–1, y 0–1 (.→${key} 1)`);

      const { variant: _, ...drawing } = at;
      const stray = await call("set_pixels", { ...drawing, version: v, pixels: [[1, 0, key]] });
      expect(stray.error).toBe(true);
      expect(stray.text).toContain(`${key} is a colour of rusted alone`);
      const turned = await call("transform", {
        ...{ file: "hull", version: v, op: "turn", frame: 0, degrees: 180 },
      });
      expect(turned.text).toContain("not turned: rusted has decals on frame 0");

      await write("palette", { op: "remove", ch: key });
      expect(await disk("hull")).toEqual(hull());
      await write("set_pixels", { pixels: [[0, 0, "B"]] });
      // Its last colour gone, the variant is there for its decals alone.
      await write("palette", { op: "remove", ch: "A" });
      expect((await disk("hull")).variants).toEqual({ rusted: {} });
      await write("palette", { op: "remove" });
      const s = await disk("hull");
      expect([s.variants, s.decals]).toEqual([undefined, undefined]);
      const gone = await write("set_pixels", { pixels: [[0, 0, "B"]] });
      expect(gone.text).toContain("hull.json has no variant rusted; it has none");
    });
  });

  test("a material is set, listed and refused when it is not a word", async () => {
    await put("tyre", { name: "tyre", w: 2, h: 1, palette: PAL, frames: [["AB"]] });
    let v = versionIn((await call("read_sprite", { file: "tyre" })).text);
    const made = await call("palette", {
      ...{ file: "tyre", version: v, op: "material", ch: "A", material: "rubber" },
    });
    v = versionIn(made.text);
    expect((await disk("tyre")).materials).toEqual({ A: "rubber" });
    expect((await call("read_sprite", { file: "tyre" })).text).toContain("made of: A rubber");
    const bad = await call("palette", {
      ...{ file: "tyre", version: v, op: "material", ch: "B", material: "Steel Wool" },
    });
    expect(bad.text).toContain("cannot be a material");
    await call("palette", { file: "tyre", version: v, op: "material", ch: "A", material: "" });
    expect((await disk("tyre")).materials).toBeUndefined();
  });

  test("render is a PNG about 512 px; a lineup stands sprites on one baseline at one scale", async () => {
    await put("tall", {
      name: "tall",
      w: 2,
      h: 4,
      palette: PAL,
      frames: [
        ["AA", "AA", "AA", "AA"],
        ["BB", "BB", "BB", "BB"],
      ],
    });
    await put("short", { name: "short", w: 2, h: 2, palette: PAL, frames: [["BB", "BB"]] });
    const size = (data: string) => {
      const png = Buffer.from(data, "base64");
      return [png.readUInt32BE(16), png.readUInt32BE(20)];
    };

    const one = await call("render", { file: "tall" });
    expect(one.content[0].type).toBe("image");
    expect(size(one.content[0].data!)).toEqual([256, 512]);
    expect(one.text).toContain("at ×128");

    const strip = await call("render", { file: "tall", frames: [0, 1] });
    expect(strip.text).toContain("2 across");
    // Two 2×4 cells and a gutter: 5×4 cells, ×102.
    expect(size(strip.content[0].data!)).toEqual([510, 408]);

    const lineup = await call("render_lineup", { sprites: [{ file: "tall" }, { file: "short" }] });
    expect(lineup.text).toContain("1. tall.json frame 0: 2×4, x 0–1");
    expect(lineup.text).toContain("2. short.json frame 0: 2×2, x 4–5");
    expect(size(lineup.content[0].data!)).toEqual([510, 340]);
  });

  test("a ruled grid labels each ten and numbers each row", () => {
    const row = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefgh";
    expect(ruled([row.slice(8), row.slice(8)], 8, 9)).toBe(
      [
        "    8  10         20         30",
        "    89 0123456789 0123456789 0123",
        " 9  IJ KLMNOPQRST UVWXYZabcd efgh",
        "10  IJ KLMNOPQRST UVWXYZabcd efgh",
      ].join("\n"),
    );
  });
});
