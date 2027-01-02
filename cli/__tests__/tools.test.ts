import { execFileSync } from "node:child_process";

import { liftPart, type SpriteFile } from "dab-core";
import { describe, expect, test } from "vitest";

import { call, disk, edit, PAL, put, root, store } from "./client";

describe("palette", () => {
  const sign = { name: "sign", w: 2, h: 1, palette: PAL, frames: [["AB"]] };

  test("adds several colours at once and says the key of each", async () => {
    await put("sign", sign);
    const colours = [{ hex: "#00ff00" }, { hex: "#111111", ch: "C" }, { hex: "#222222" }];
    const added = await edit("palette", "sign", { op: "add", colours });
    expect(added.text).toContain("the new colours' keys, in their order: D C E");
    expect((await disk("sign")).palette).toEqual({
      ...PAL,
      ...{ D: "#00ff00", C: "#111111", E: "#222222" },
    });
  });

  test("recolours several at once, in a variant too", async () => {
    await put("sign", sign);
    const colours = [
      { hex: "#110000", ch: "A" },
      { hex: "#000011", ch: "B" },
    ];
    await edit("palette", "sign", { op: "set", variant: "night", colours });
    expect((await disk("sign")).variants).toEqual({ night: { A: "#110000", B: "#000011" } });
  });

  test("refuses them all for one that cannot be", async () => {
    await put("sign", sign);
    const add = (colours: object[]) => edit("palette", "sign", { op: "add", colours });
    const green = { hex: "#00ff00" };
    const taken = await add([green, { ...green, ch: "A" }]);
    expect(taken.text).toContain("already has A (#ff0000); use op set");
    const twice = await add([
      { ...green, ch: "C" },
      { ...green, ch: "C" },
    ]);
    expect(twice.text).toContain("C is given to two of the colours");
    const both = await edit("palette", "sign", { op: "add", hex: "#00ff00", colours: [green] });
    expect(both.text).toContain("either `colours`, or `hex` and `ch`");
    expect((await disk("sign")).palette).toEqual(PAL);
  });
});

describe("read_sprite", () => {
  const hull: SpriteFile = {
    ...{ name: "ship", w: 4, h: 1, palette: { ...PAL, C: "#00ff00", D: "#222222" } },
    materials: { A: "steel" },
    variants: { night: { A: "#110000" }, rust: { B: "#aa5500" } },
    animations: { fly: [0, 1], land: [1, 0] },
    frames: [["ABCD"], ["ABCD"]],
  };
  const cut = liftPart(hull, "nose", [[0, 0]], { cut: true })!.node;
  const withNose = (nose: object): SpriteFile => ({
    ...cut,
    parts: [{ ...cut.parts![0], ...nose }],
  });
  const noseOf = async (s: SpriteFile) => {
    await put("ship", s);
    const { text } = await call("read_sprite", { file: "ship" });
    return text
      .slice(text.indexOf("nose at"))
      .split("\n")
      .slice(1)
      .map((l) => l.trim());
  };

  test("names what a part has as its parent has it", async () => {
    expect(await noseOf(cut)).toEqual([
      "as the sprite's: palette; materials; variant night, rust; animation fly, land",
    ]);
  });

  test("gives what differs, a palette that is mostly the same by the difference", async () => {
    const { D: _, ...most } = hull.palette as Record<string, string>;
    const nose = {
      palette: { ...most, B: "#0000ee" },
      variants: { ...hull.variants, rust: { B: "#bb6600" } },
      animations: { fly: [0, 1], open: [1] },
    };
    expect(await noseOf(withNose(nose))).toEqual([
      "as the sprite's: materials; variant night; animation fly",
      "palette: A #ff0000  B #0000ee  C #00ff00",
      "variant rust: B #bb6600",
      "animation open: [1]",
    ]);
    expect(await noseOf(withNose({ palette: { ...hull.palette, A: "#ee0000" } }))).toContain(
      "palette: the sprite's, but A #ee0000",
    );
  });

  test("names what a part has as another before it, apart from the sprite", async () => {
    const lamp = { w: 1, h: 1, palette: { R: "#ee0000" }, frames: [["R"]] };
    const parts = ["left", "right"].map((name, x) => ({ name, x, y: 0, ...lamp }));
    await put("ship", { ...hull, parts });
    const { text } = await call("read_sprite", { file: "ship" });
    expect(text).toContain("left at 0,0: 1×1, 1 frame\n    palette: R #ee0000");
    expect(text).toContain("right at 1,0: 1×1, 1 frame\n    as left's: palette");
  });
});

describe("part lift from seeds", () => {
  const ship = {
    ...{ name: "ship", w: 6, h: 1, palette: PAL },
    frames: [["BAAB.B"], [".BAAB."], ["AA..BB"]],
  };

  test("takes what touches them on each frame, and leaves another of the colour", async () => {
    await put("ship", ship);
    const args = { op: "lift", name: "hull", chars: "A" };
    const lifted = await edit("part", "ship", { ...args, seeds: [{ x: 1, y: 0 }] });
    expect(lifted.text).toContain("cells taken, frame by frame: 2 2 0");
    expect(lifted.text).toContain("not found on frame 2");
    await put("ship", ship);
    const seeds = [
      { x: 1, y: 0 },
      { x: 0, y: 0, frame: 2 },
    ];
    const all = await edit("part", "ship", { ...args, seeds });
    expect(all.text).not.toContain("not found");
    const s = await disk("ship");
    expect(s.frames).toEqual([["B..B.B"], [".B..B."], ["....BB"]]);
    expect(s.parts).toMatchObject([
      { name: "hull", x: 0, w: 4, frames: [[".AA."], ["..AA"], ["AA.."]] },
    ]);
  });

  test("says what a seed is on when it is not on the piece", async () => {
    await put("ship", ship);
    const lift = (args: object) => edit("part", "ship", { op: "lift", name: "hull", ...args });
    const seed = (x: number, more = {}) => ({ seeds: [{ x, y: 0 }], ...more });
    expect((await lift(seed(4))).text).toContain(
      "seed (4,0) on frame 0 of ship.json is on nothing",
    );
    expect((await lift(seed(0, { chars: "A" }))).text).toContain("is on B, not on A");
    expect((await lift(seed(9))).text).toContain("seed (9,0) is off ship.json, which is 6×1");
    expect((await lift({})).text).toContain("a lift takes a rectangle");
    expect((await lift({ x: 0, ...seed(0) })).text).toContain("a lift takes a rectangle");
  });
});

describe("posed renders", () => {
  /** What a render's picture is of, in the sprite's own pixels, one pixel a cell. */
  const look = async (args: object) => {
    const { content, text, error } = await call("render", { file: "car", size: 64, ...args });
    const png = content.find((c) => c.type === "image")?.data;
    return { png, text, error };
  };
  const car = (parts: object[], frames = [["AAAA", "...."]]): SpriteFile =>
    ({ name: "car", w: 4, h: 2, palette: PAL, frames, parts }) as SpriteFile;
  const door = {
    ...{ name: "door", x: 0, y: 1, w: 2, h: 1, palette: PAL },
    frames: [["B."], ["BB"]],
    animations: { open: [1, 0] },
  };
  const knob = { name: "knob", x: 0, y: 0, w: 1, h: 1, palette: PAL, frames: [["A"]] };

  test("show a part moved, mirrored, on a frame or left out, and write nothing", async () => {
    const poses = [
      [{ dx: 2 }, { ...door, x: 2 }],
      [{ flip: "h" }, { ...door, flip: "h" }],
      [{ frame: 1 }, { ...door, frames: [["BB"]], animations: undefined }],
      [{ hide: true }, { ...door, frames: [[".."]], animations: undefined }],
    ] as const;
    for (const [pose, same] of poses) {
      await put("car", car([same]));
      const wanted = await look({});
      await put("car", car([door]));
      const before = await look({});
      const shown = await look({ pose: [{ part: "door", ...pose }] });
      expect(shown.png).toBe(wanted.png);
      expect(shown.png).not.toBe(before.png);
      expect(shown.text).toContain("posed for the picture: door ");
      expect(await disk("car")).toEqual(car([door]));
    }
  });

  test("play a part's own animation, a step a picture", async () => {
    await put("car", car([door]));
    const played = await look({ frames: [0, 0], pose: [{ part: "door", animation: "open" }] });
    const frames = [["AAAA", "...."], ["AAAA", "...."]]; // prettier-ignore
    await put("car", car([{ ...door, frames: [["BB"], ["B."]] }], frames));
    expect(played.png).toBe((await look({ frames: [0, 1] })).png);
  });

  test("leave out what is on a part that is", async () => {
    await put("car", car([{ ...door, parts: [knob] }]));
    const gone = await look({ pose: [{ part: "door", hide: true }] });
    await put("car", car([]));
    expect(gone.png).toBe((await look({})).png);
  });

  test("say what there is where a pose asks for what there is not", async () => {
    await put("car", car([door]));
    const refused = async (pose: object) =>
      (await look({ pose: [{ part: "door", ...pose }] })).text;
    expect(await refused({ part: "roof" })).toContain("has no part roof; its parts: door");
    expect(await refused({ frame: 7 })).toContain("car.json › door has 2 frames, 0–1");
    expect(await refused({ animation: "shut" })).toContain("no animation shut; it has: open");
    expect(await refused({ frame: 1, animation: "open" })).toContain("not both");
  });

  test("stand side by side in a lineup", async () => {
    await put("car", car([door]));
    const pose = [{ part: "door", dx: 1, dy: -1 }];
    const both = await call("render_lineup", { sprites: [{ file: "car" }, { file: "car", pose }] });
    expect(both.text).toContain(
      "2. car.json frame 0: 4×2, x 6–9, posed for the picture: door moved 1,-1",
    );
  });
});

describe("outline and shade", () => {
  const palette = { ...PAL, K: "#000000", L: "#ffffff", D: "#333333" };
  const hull = {
    ...{ name: "hull", w: 5, h: 5, palette },
    frames: [[".....", ".AAA.", ".ABA.", ".AAA.", "....."]],
  };

  test("make a shaded hull with a line round it, in one batch", async () => {
    await put("hull", hull);
    const { version } = await store.load("hull");
    const ops = [
      { tool: "shade", args: { frame: 0, bands: "LAD", chars: "A" } },
      { tool: "outline", args: { frame: 0, ch: "K" } },
    ];
    const done = await call("batch", { file: "hull", version, ops });
    expect(done.error).toBe(false);
    expect((await disk("hull")).frames[0]).toEqual([".KKK.", "KLLLK", "KABAK", "KDDDK", ".KKK."]);
  });

  test("draw on the other half too, and only on what they are about", async () => {
    await put("hull", hull);
    const mirror = ["left-right"];
    const shaded = { frame: 0, bands: "D", chars: "A", x: 0, w: 2, mirror };
    await edit("shade", "hull", shaded);
    expect((await disk("hull")).frames[0][2]).toBe(".DBD.");
    await edit("outline", "hull", { frame: 0, ch: "K", side: "inside", x: 0, w: 2, mirror });
    expect((await disk("hull")).frames[0]).toEqual([".....", ".KAK.", ".KBK.", ".KAK.", "....."]);
  });

  test("say so where there is nothing to draw, or some of it is off the grid", async () => {
    await put("hull", { ...hull, w: 1, h: 1, frames: [["A"]] });
    const line = { frame: 0, ch: "K" };
    const refused = async (tool: string, args: object) =>
      (await edit(tool, "hull", args as never)).text;
    expect(await refused("outline", line)).toContain("no empty cell beside it on the 1×1 grid");
    expect(await refused("outline", { ...line, chars: "B" })).toContain("nothing in B on frame 0");
    expect(await refused("shade", { frame: 0, bands: "LD", chars: "B" })).toContain("nothing in B");
    expect(await refused("shade", { frame: 0, bands: "LD", widths: [1] })).toContain(
      "2 bands and 1",
    );
    expect(await refused("shade", { frame: 0, bands: "LZ" })).toContain(`"Z" is not in`);
    await put("hull", { ...hull, w: 2, h: 1, frames: [["AB"]] });
    expect(await refused("outline", { ...line, chars: "A" })).toContain(
      "`over` over what is beside it",
    );
    await put("hull", { ...hull, w: 2, h: 1, frames: [["A."]] });
    expect((await edit("outline", "hull", line)).text).toContain("3 cells were off the 2×1");
  });
});

describe("rebase", () => {
  const ship = (rows: string[], more: Partial<SpriteFile> = {}): SpriteFile => ({
    ...{ name: "ship", w: rows[0].length, h: rows.length, palette: PAL, frames: [rows] },
    ...more,
  });

  test("puts the hand's edits on new art from another file, and says where both changed", async () => {
    await put("ship", ship(["AAAA", "AAAA"]));
    const { version: base } = await store.load("ship");
    await put("ship", ship(["BAAA", "AA.A"]));
    await put("ship-new", ship(["AAAB", "AABA"]));
    const done = await edit("rebase", "ship", { base, generated: "ship-new" });
    expect(done.text).toContain("1 cells drawn by hand are on the new art");
    expect(done.text).toContain(
      "ship.json: 1 cells changed by both, the hand's taken: frame 0 (2,1) hand . generated B",
    );
    expect(await disk("ship")).toEqual(ship(["BAAB", "AA.A"]));
  });

  test("says which paint has nothing left to be on", async () => {
    await put("ship", ship(["AAA"]));
    const { version: base } = await store.load("ship");
    await put("ship", ship(["BAB"]));
    await put("ship-new", ship([".AA"]));
    const done = await edit("rebase", "ship", { base, generated: "ship-new" });
    expect(done.text).toContain(
      "ship.json: 1 cells painted by hand are left out, as the generated art has nothing there to " +
        "paint: frame 0 (0,0) hand B",
    );
    expect(await disk("ship")).toEqual(ship([".AB"]));
  });

  test("takes the hand's from git, when the script has written over them", async () => {
    const git = (...args: string[]) => execFileSync("git", ["-C", root, ...args]);
    git("init", "-q");
    const commit = async (s: SpriteFile) => {
      await put("ship", s);
      git("add", ".");
      const who = ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false"];
      git(...who, "commit", "-qm", "ship");
    };
    await commit(ship(["AA"]));
    await commit(ship(["BA"]));
    await put("ship", ship([".....", "..AAB"]));
    const done = await edit("rebase", "ship", {
      base: "git:HEAD~1",
      hand: "committed",
      dx: 2,
      dy: 1,
    });
    expect(done.text).toContain("the edits moved 2,1 with the art");
    expect(await disk("ship")).toEqual(ship([".....", "..BAB"]));
    const gone = await edit("rebase", "ship", { base: "git:nowhere", hand: "committed" });
    expect(gone.text).toContain("ship is not in git's commit nowhere");
  });

  test("refuses what it cannot tell apart, and a call with no side left out", async () => {
    await put("ship", ship(["AA"]));
    const { version: base } = await store.load("ship");
    await put("ship", ship(["AAB"]));
    await put("new", ship(["AB"]));
    const wide = await edit("rebase", "ship", { base, generated: "new" });
    expect(wide.text).toContain("the sprite had its size changed from 2×1 to 3×1 by hand");
    expect((await edit("rebase", "ship", { base })).text).toContain("pass `hand` or `generated`");
  });
});
