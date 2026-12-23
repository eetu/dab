// One side made the mirror image of the other: the same sides whichever way the slices are cut,
// and, since an earlier version, only what was drawn.
import { describe, expect, test } from "vitest";

import {
  flipBody,
  mirrorSide,
  opposite,
  recutSlices,
  SIDES,
  sidesOf,
  type SpriteFile,
  voxelsOf,
  WAYS,
} from "../src/index.ts";

const PALETTE = { R: "#ff0000", G: "#00ff00", B: "#0000ff" };
const flat = (...rows: string[]): SpriteFile => ({
  name: "flat",
  w: rows[0].length,
  h: rows.length,
  palette: PALETTE,
  frames: [rows],
});
/** Three across, two high, three deep, no two of its sides alike. */
const box = (): SpriteFile => ({
  ...flat("R.G", "BBB"),
  slices: [{ frames: [["G..", "R.B"]] }, { frames: [["BR.", "..G"]] }],
});

describe("mirroring", () => {
  test("a half goes over the other, its holes too, and the middle stays", () => {
    const done = mirrorSide(flat("R.B.G", "..BGG"), "left");
    expect(done.body.frames[0]).toEqual(["R.B.R", "..B.."]);
    expect(done).toMatchObject({ changed: 3, over: 3, off: 0 });
    expect(mirrorSide(flat("RG", "B."), "bottom").body.frames[0]).toEqual(["B.", "B."]);
  });

  test("about a middle of its own, what falls off the grid is counted", () => {
    const done = mirrorSide(flat("RGB..."), "left", { at: 2.5 });
    expect(done.body.frames[0]).toEqual(["RGBBGR"]);
    expect(mirrorSide(flat("RGB."), "right", { at: 0.5 })).toMatchObject({ off: 1 });
  });

  test("a side is the same side of the thing however it is cut", () => {
    expect(sidesOf(flat("RG"))).toEqual(["left", "right"]);
    expect(sidesOf(box())).toEqual(SIDES);
    for (const side of SIDES) {
      const want = voxelsOf(mirrorSide(box(), side).body).px;
      expect(want).not.toEqual(voxelsOf(box()).px);
      for (const way of WAYS)
        expect(voxelsOf(mirrorSide(recutSlices(box(), way), side).body).px).toEqual(want);
    }
    expect(SIDES.map(opposite)).toEqual(["right", "left", "bottom", "top", "back", "front"]);
  });

  test("since a version, only what was drawn goes over, and the other side keeps its own", () => {
    const was = flat("GB..BR");
    const now = flat("RB..GR");
    // The left drew an R; the right drew a G, which nothing on the left answers.
    const done = mirrorSide(now, "left", { since: was });
    expect(done).toMatchObject({ changed: 0, kept: 1 });
    const both = mirrorSide(flat("BB..GR"), "left", { since: was });
    expect(both.body.frames[0]).toEqual(["BB..GB"]);
    const deep = { ...box(), slices: [{ frames: [["G..", "R.B"]] }, { frames: [["GR.", "..G"]] }] };
    for (const way of WAYS)
      expect(mirrorSide(deep, "back", { since: recutSlices(box(), way) })).toMatchObject({
        changed: 1,
      });
  });

  test("only the cells asked for are taken", () => {
    const done = mirrorSide(flat("RGBB.."), "left", { only: (x) => x === 1 });
    expect(done.body.frames[0]).toEqual(["RGBBG."]);
  });

  test("a flip turns the slices over with the grid", () => {
    const { frames, slices } = flipBody(box(), "h");
    expect(frames[0]).toEqual(["G.R", "BBB"]);
    expect(slices?.map((l) => l.frames[0][0])).toEqual(["..G", ".RB"]);
  });
});
