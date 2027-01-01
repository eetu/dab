// The 3D panel and the slices it shows: a sprite in depth, its grid in front and its
// slices behind. What matters is that only a sprite with slices has the panel, that it
// shows the slices in their order and follows a stroke on any of them, that a slice is
// drawn on like any node, that a colour taken out while one is in hand is taken out of
// them all, that a drag turns it and is remembered, and that a cut shows its inside.
import { slicePath, voxelAt, voxelsOf } from "dab-core";
import { mount, unmount } from "svelte";
import { beforeEach, expect, test } from "vitest";

import App from "../App.svelte";
import {
  addSlice,
  editor,
  history,
  loadSprite,
  lookAtSlice,
  paint,
  removeColour,
  selectNode,
  turnTo,
} from "../lib/editor.svelte";
import { panels, setVoxelOrbit, toggleFold } from "../lib/panels.svelte";
import { endLook, hurry, isTurned, lookAtWhole, turnBy, viewNow } from "../lib/space.svelte";
import { axesOf, renderVoxels, type Section, surfaceAt } from "../lib/voxels";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A box three voxels deep: blue in front, a green ring behind it, red at the back. */
const ring = ["GGGGG", "G...G", "G...G", "G...G", "GGGGG"];
const full = (c: string) => Array.from({ length: 5 }, () => c.repeat(5));
const CUBE = {
  name: "cube",
  w: 5,
  h: 5,
  palette: { R: "#ff0000", G: "#00ff00", B: "#0000ff" },
  frames: [full("B")],
  slices: [{ frames: [ring] }, { frames: [full("R")] }],
};

let host: HTMLElement;
let stop: () => void;

const unfold = (open: boolean) => {
  if (!panels.folded.voxels !== open) toggleFold("voxels");
};

beforeEach(async () => {
  host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.appendChild(host);
  const app = mount(App, { target: host });
  stop = () => {
    unmount(app);
    host.remove();
  };
  await sleep(60);
  loadSprite(structuredClone(CUBE), "cube.json");
  setVoxelOrbit({ yaw: 0, pitch: 0 });
  await sleep(60);
  return () => {
    unfold(false);
    stop();
  };
});

const art = () => host.querySelector('[data-testid="voxels-canvas"]') as HTMLCanvasElement | null;
/** The colour at the middle of the view. */
const middle = () => {
  const c = art()!;
  return [...c.getContext("2d")!.getImageData(c.width >> 1, c.height >> 1, 1, 1).data];
};
/** How many pixels of the view's middle row are covered. */
const across = () => {
  const c = art()!;
  const row = c.getContext("2d")!.getImageData(0, c.height >> 1, c.width, 1).data;
  return row.filter((v, i) => i % 4 === 3 && v).length;
};
/** The colour `dx`, `dy` from the middle of the view, as the palette's key; "." for none. */
const seenAt = (dx: number, dy: number) => {
  const c = art()!;
  const at = [(c.width >> 1) + dx, (c.height >> 1) + dy] as const;
  const [r, g, b, a] = c.getContext("2d")!.getImageData(...at, 1, 1).data;
  if (!a) return ".";
  return r > Math.max(g, b) ? "R" : g > b ? "G" : "B";
};
/** A pointer or wheel event's place, from the middle of the view. */
const from = (dx: number, dy: number) => {
  const box = art()!.getBoundingClientRect();
  return {
    clientX: box.left + box.width / 2 + dx,
    clientY: box.top + box.height / 2 + dy,
    bubbles: true,
    cancelable: true,
  };
};
/** A wheel over it, and whether it was taken from the page. */
const wheel = async (dx: number, dy: number, init: WheelEventInit) => {
  const e = new WheelEvent("wheel", { ...from(dx, dy), ...init });
  art()!.dispatchEvent(e);
  await sleep(40);
  return e.defaultPrevented;
};
const panel = () => host.querySelector('[data-testid="voxels"]');

test("only a sprite in depth has the panel; folded until asked for, then as wide as the column", async () => {
  loadSprite({ ...structuredClone(CUBE), slices: undefined }, "flat.json");
  unfold(true);
  await sleep(60);
  expect(art(), "a flat sprite has no 3D panel").toBeNull();
  loadSprite(structuredClone(CUBE), "cube.json");
  unfold(false);
  await sleep(40);
  expect(art(), "folded, it draws nothing").toBeNull();
  unfold(true);
  await sleep(60);
  const c = art()!;
  const room = (panel() as HTMLElement).clientWidth;
  expect([c.width, c.height]).toEqual([room, room]);
  // Whole pixels a voxel, as many as fit a turn of it.
  const scale = Math.floor(room / Math.ceil(Math.hypot(5, 5, 3)));
  expect(across()).toBe(5 * scale);
});

test("shows the front square on, and what is behind it once it is drawn away", async () => {
  unfold(true);
  await sleep(60);
  const [r, g, b, a] = middle();
  expect(a).toBe(255);
  expect(b, "square on, the front is what shows").toBeGreaterThan(Math.max(r, g));
  // Erase the middle of the front: through the green ring's hole, the back.
  editor.tool = "eraser";
  paint([[2, 2]], true);
  await sleep(60);
  const [r2, g2, b2] = middle();
  expect(r2, "the view follows the stroke").toBeGreaterThan(Math.max(g2, b2));
});

test("a slice is drawn on like any node, and the view follows it", async () => {
  unfold(true);
  await sleep(60);
  editor.tool = "eraser";
  paint([[2, 2]], true);
  // Close the ring's hole from slice 1, in green.
  selectNode(slicePath(1));
  await sleep(40);
  editor.tool = "pencil";
  editor.ink = "G";
  paint([[2, 2]], true);
  await sleep(60);
  expect(editor.sprite.slices?.[0].frames[0][2]).toBe("G.G.G");
  const [r, g, b] = middle();
  expect(g, "the slice behind the front shows through it").toBeGreaterThan(Math.max(r, b));
});

test("a slice added from its menu is a copy to draw over; a colour taken out goes from them all", async () => {
  addSlice();
  await sleep(40);
  expect(editor.sprite.slices?.length).toBe(3);
  expect(editor.path).toEqual(slicePath(3));
  expect(editor.sprite.slices?.[2].frames).toEqual([full("R")]);
  // With a slice in hand, the palette is the sprite's: taking green out takes it out of the ring.
  selectNode(slicePath(2));
  removeColour("G");
  await sleep(20);
  expect(editor.sprite.palette.G).toBeUndefined();
  expect(editor.sprite.slices?.[0].frames[0][0]).toBe(".....");
});

test("a drag in it turns it, and where it looks from is remembered", async () => {
  unfold(true);
  await sleep(60);
  const c = art()!;
  const before = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data.join();
  const box = c.getBoundingClientRect();
  const at = (dx: number) => ({
    clientX: box.left + box.width / 2 + dx,
    clientY: box.top + box.height / 2,
    pointerId: 1,
    bubbles: true,
  });
  c.dispatchEvent(new PointerEvent("pointerdown", at(0)));
  c.dispatchEvent(new PointerEvent("pointermove", at(60)));
  c.dispatchEvent(new PointerEvent("pointerup", at(60)));
  await sleep(60);
  const after = art()!.getContext("2d")!.getImageData(0, 0, c.width, c.height).data.join();
  expect(after, "turned, it shows something else").not.toBe(before);
  expect(panels.voxels.yaw).toBeCloseTo(60 * 0.012, 5);
});

/** The closest it is looked at, px a voxel. */
const CLOSEST = 48;

/** One green voxel on a blue front, up and to the right of its middle. */
const SPOT = {
  ...CUBE,
  frames: [["BBBBB", "BBBGB", "BBBBB", "BBBBB", "BBBBB"]],
  slices: [{ frames: [full("R")] }, { frames: [full("R")] }],
};

test("a pinch zooms on what is under it; a scroll pans once there is more than shows", async () => {
  unfold(true);
  loadSprite(structuredClone(SPOT), "spot.json");
  await sleep(60);
  const k = across() / 5;
  expect(seenAt(k, -k)).toBe("G");
  expect(await wheel(0, 0, { deltaY: 40 }), "whole, a scroll is the page's").toBe(false);
  for (let i = 0; i < 3; i++) await wheel(k, -k, { deltaY: -50, ctrlKey: true });
  for (const [dx, dy] of [
    [0, 0],
    [0.4, 0.4],
    [-0.4, -0.4],
  ])
    expect(seenAt(k + dx * CLOSEST, -k + dy * CLOSEST), "the spot fills more, where it was").toBe(
      "G",
    );
  expect(await wheel(0, 0, { deltaX: k, deltaY: -k }), "a scroll is its own now").toBe(true);
  expect(seenAt(0, 0), "panned, the spot is in the middle").toBe("G");
  for (let i = 0; i < 4; i++) await wheel(30, 30, { deltaY: 50, ctrlKey: true });
  expect(across(), "zoomed out, it is whole again").toBe(5 * k);
  expect(seenAt(k, -k)).toBe("G");
});

test("zoomed in, it turns about what is in the middle; Space-drag pans; another sprite opens whole", async () => {
  unfold(true);
  loadSprite(structuredClone(SPOT), "spot.json");
  await sleep(60);
  const k = across() / 5;
  for (let i = 0; i < 3; i++) await wheel(k, -k, { deltaY: -50, ctrlKey: true });
  await wheel(0, 0, { deltaX: k, deltaY: -k });
  const drag = async (to: number) => {
    art()!.dispatchEvent(new PointerEvent("pointerdown", { ...from(0, 0), pointerId: 1 }));
    const by = { ...from(to, 0), pointerId: 1, movementX: to };
    art()!.dispatchEvent(new PointerEvent("pointermove", by));
    art()!.dispatchEvent(new PointerEvent("pointerup", by));
    await sleep(40);
  };
  await drag(80);
  expect(panels.voxels.yaw).toBeCloseTo(80 * 0.012, 5);
  expect(seenAt(0, 0), "turned, the spot is still in the middle").toBe("G");
  setVoxelOrbit({ yaw: 0, pitch: 0 });
  window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", key: " " }));
  await drag(CLOSEST);
  window.dispatchEvent(new KeyboardEvent("keyup", { code: "Space", key: " " }));
  expect(panels.voxels.yaw, "a Space-drag does not turn it").toBe(0);
  expect(seenAt(0, 0), "the spot went along with the hand").toBe("B");
  loadSprite(structuredClone(CUBE), "cube.json");
  await sleep(60);
  expect(across()).toBe(5 * k);
});

test("two fingers zoom and pan it, and do not turn it", async () => {
  unfold(true);
  await sleep(60);
  const k = across() / 5;
  const finger = (type: string, pointerId: number, dx: number) =>
    art()!.dispatchEvent(new PointerEvent(type, { ...from(dx, 0), pointerId }));
  finger("pointerdown", 1, -20);
  finger("pointerdown", 2, 20);
  finger("pointermove", 1, -30);
  finger("pointermove", 2, 30);
  finger("pointerup", 1, -30);
  finger("pointermove", 2, 60);
  finger("pointerup", 2, 60);
  await sleep(60);
  expect(Math.abs(across() - 5 * k * 1.5)).toBeLessThan(1);
  expect(panels.voxels).toEqual({ yaw: 0, pitch: 0 });
  (host.querySelector('[aria-label="Fit to panel"]') as HTMLButtonElement).click();
  await sleep(40);
  expect(across()).toBe(5 * k);
});

test("T and the axes go round its sides: another grid each, the thing in the panel the same", async () => {
  unfold(true);
  selectNode(slicePath(1));
  await sleep(60);
  const seen = () => {
    const c = art()!;
    return [...c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data].join();
  };
  const side = (name: string) =>
    host.querySelector(`[aria-label="Sides"] [aria-label="${name}"]`) as HTMLButtonElement | null;
  const at = () => [editor.sprite.stack, editor.sprite.w, editor.sprite.h, editor.path.length];
  const press = async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "t" }));
    await sleep(60);
  };
  const before = seen();
  await press();
  expect(at()).toEqual(["down", 5, 3, 0]);
  expect(editor.sprite.frames[0]).toEqual(["RRRRR", "GGGGG", "BBBBB"]);
  expect(side("Top")!.getAttribute("aria-pressed")).toBe("true");
  expect(seen()).toBe(before);
  await press();
  expect(at()).toEqual(["left", 3, 5, 0]);
  expect(editor.sprite.frames[0]).toEqual(Array.from({ length: 5 }, () => "BGR"));
  expect(seen()).toBe(before);
  side("Front")!.click();
  await sleep(60);
  expect(editor.sprite.frames).toEqual(CUBE.frames);
  expect(editor.sprite.slices).toEqual(CUBE.slices);
  expect(history.undo, "and turning it is no edit").toBe(0);
});

test("a cut opens on the first slice with anything in it", async () => {
  const low = [".....", ".....", ...full("B").slice(2)];
  loadSprite({ ...structuredClone(CUBE), frames: [low], slices: [{ frames: [low] }] }, "cube.json");
  turnTo("top");
  expect(editor.path).toEqual(slicePath(2));
  turnTo("right");
  expect(editor.path).toEqual([]);
});

/** A part that borrows a sprite nobody has, so nobody knows how deep it is. */
const GONE = { name: "lid", x: 0, y: 0, use: "gone" };
const WHY = "its part lid draws gone, which is not in the folder";

test("the sides are offered whatever is folded, not for a flat sprite, and greyed with the reason", async () => {
  const sides = () => [...host.querySelectorAll<HTMLButtonElement>('[aria-label="Sides"] button')];
  expect(sides().map((b) => [b.ariaLabel, b.disabled])).toEqual(
    ["Left", "Right", "Top", "Bottom", "Front", "Back"].map((name) => [name, false]),
  );
  loadSprite({ ...structuredClone(CUBE), parts: [GONE] }, "cube.json");
  await sleep(60);
  expect(sides().map((b) => [b.disabled, b.title])).toEqual(Array(6).fill([true, WHY]));
  loadSprite({ ...structuredClone(CUBE), slices: undefined }, "flat.json");
  await sleep(60);
  expect(sides()).toEqual([]);
});

const cutFrom = async (label: string) => {
  (
    host.querySelector(`[aria-label="Cross-section"] [aria-label="${label}"]`) as HTMLButtonElement
  ).click();
  await sleep(40);
};
/** What is chosen above the canvas; undefined where there is nothing to choose. */
const cutSide = () =>
  host.querySelector('[aria-label="Cross-section"] [aria-pressed="true"]')?.ariaLabel;
const cutTo = async (at: number) => {
  lookAtSlice(at);
  await sleep(40);
};
const readout = () =>
  host.querySelector('[aria-label="Slice"] output')?.textContent?.replace(/\s+/g, " ").trim();

test("cut across, it shows what is inside, the cut in the art's own colours", async () => {
  unfold(true);
  await sleep(60);
  expect(cutSide(), "a cut nobody asked for").toBe("Off");

  await cutFrom("Front");
  expect(readout()).toBe("#1 / 2");
  // Through the ring the red shows, darker for being behind the cut.
  const [r, g, b] = middle();
  expect([r > 100 && r < 255, g, b]).toEqual([true, 0, 0]);
  await cutTo(2);
  expect(middle()).toEqual([255, 0, 0, 255]);

  // From behind it is the other half that goes: the ring's back, and the front through it.
  await cutTo(1);
  setVoxelOrbit({ yaw: Math.PI, pitch: 0 });
  await sleep(40);
  expect(seenAt(0, 0)).toBe("B");

  // The plane is drawn round the cube, a voxel out: square on, a square.
  const plane = () => host.querySelector('[data-testid="voxels"] polygon')!.getBoundingClientRect();
  const wide = plane().width;
  expect([plane().height, wide > across()]).toEqual([wide, true]);
  // Edge on, a line, where the cut is: the back face of the middle layer, half a voxel off.
  setVoxelOrbit({ yaw: Math.PI / 2, pitch: 0 });
  await sleep(40);
  expect(plane().width).toBeLessThan(2);
  expect(plane().height).toBeCloseTo(wide, 0);

  await cutFrom("Side");
  expect(readout()).toBe("#2 / 4");
  setVoxelOrbit({ yaw: 0, pitch: 0 });
  await cutFrom("Off");
  expect([cutSide(), seenAt(0, 0)]).toEqual(["Off", "B"]);
});

test("a cut along the slices opens at the one in hand; another sprite opens whole", async () => {
  unfold(true);
  selectNode(slicePath(2));
  await sleep(60);
  await cutFrom("Front");
  expect(readout()).toBe("#2 / 2");
  loadSprite(structuredClone(CUBE), "other.json");
  await sleep(60);
  expect(cutSide()).toBe("Off");
});

/** Drags the outline of the slice in the panel by `dx`, `dy`. */
const dragCut = async (dx: number, dy: number) => {
  const line = host.querySelector('[data-testid="voxels"] [data-testid="slice-hold"]')!;
  const { left, top } = line.getBoundingClientRect();
  const send = (type: string, x: number, y: number) =>
    line.dispatchEvent(
      new PointerEvent(type, { clientX: left + x, clientY: top + y, pointerId: 1, bubbles: true }),
    );
  send("pointerdown", 0, 0);
  send("pointermove", dx / 2, dy / 2);
  send("pointermove", dx, dy);
  send("pointerup", dx, dy);
  await sleep(40);
};

test("the outline is dragged along the one way the cut goes, and stops at the ends", async () => {
  unfold(true);
  await sleep(60);
  const k = across() / 5;
  await cutFrom("Top");
  expect(readout()).toBe("#2 / 4");
  await dragCut(3 * k, k);
  expect(readout(), "across is nothing to it").toBe("#3 / 4");
  await dragCut(0, -2 * k);
  expect(readout()).toBe("#1 / 4");
  await dragCut(0, 40 * k);
  expect(readout()).toBe("#4 / 4");
  // Seen from its right side, deeper is to the right.
  setVoxelOrbit({ yaw: Math.PI / 2, pitch: 0 });
  await cutFrom("Front");
  await dragCut(k, 0);
  expect(readout()).toBe("#2 / 2");
  // Straight on it has no way of its own on the picture: up is deeper.
  setVoxelOrbit({ yaw: 0, pitch: 0 });
  await sleep(40);
  await dragCut(0, 16);
  expect(readout()).toBe("0 / 2");
  expect(panels.voxels, "and it does not turn").toEqual({ yaw: 0, pitch: 0 });
  await cutFrom("Off");
  await dragCut(0, -8);
  expect([readout(), cutSide()], "dragged, it is cut there").toEqual(["#1 / 2", "Front"]);
});

test("however small the picture, the outline goes the way it is dragged", async () => {
  unfold(true);
  const frames = [Array.from({ length: 20 }, () => "B".repeat(72))];
  const slices = Array.from({ length: 28 }, () => ({ frames }));
  loadSprite(
    { name: "long", w: 72, h: 20, palette: { B: "#0000ff" }, frames, slices },
    "long.json",
  );
  setVoxelOrbit({ yaw: 0.6, pitch: 0.45 });
  const outline = () => {
    const at = host.querySelector('[data-testid="voxels"] [data-testid="slice-hold"]')!;
    const [x, y] = at.getAttribute("points")!.split(/[ ,]/).map(Number);
    return [x, y];
  };
  for (const side of ["front", "back", "top", "bottom", "right", "left"] as const) {
    turnTo(side);
    lookAtSlice(9);
    for (const [dx, dy] of [
      [0, 12],
      [0, -12],
      [12, 0],
      [-12, 0],
    ]) {
      await sleep(40);
      const [x, y] = outline();
      await dragCut(dx, dy);
      const [toX, toY] = outline();
      const along = (toX - x) * dx + (toY - y) * dy;
      // Seen from the front quarter, the top and the bottom go up and down alone.
      const still = dx !== 0 && (side === "top" || side === "bottom");
      if (still) expect(along, `${side}, ${dx} across`).toBeCloseTo(0);
      else expect(along, `${side}, by ${dx}, ${dy}`).toBeGreaterThan(0);
    }
  }
});

test("there is one cut: set above the canvas, at the slice drawn on, in both pictures", async () => {
  const lines = () =>
    ["turned", "voxels"].map(
      (id) =>
        host
          .querySelector(`[data-testid="${id}"] [data-testid="slice-plane"]`)
          ?.classList.contains("cut") ?? null,
    );
  const off = host.querySelector<HTMLButtonElement>('[aria-label="Cross-section"] button')!;
  const why = "Shows in 3D: drag the axes, or open the 3D panel";
  expect([off.disabled, off.title], "with no 3D in sight").toEqual([true, why]);
  unfold(true);
  await sleep(60);
  expect([cutSide(), lines()]).toEqual(["Off", [null, false]]);
  await cutFrom("Front");
  expect([editor.path, lines()], "off the front, which has nothing before it").toEqual([
    slicePath(1),
    [null, true],
  ]);
  selectNode(slicePath(2));
  await sleep(40);
  expect(middle()).toEqual([255, 0, 0, 255]);

  await cutFrom("Top");
  expect([editor.sprite.stack, editor.path]).toEqual(["down", slicePath(2)]);
  turnTo("right");
  await sleep(40);
  expect(cutSide(), "turned by the axes, it is cut from there").toBe("Side");
  turnTo("front");
  hurry();
  lookAtWhole();
  hurry();
  await sleep(60);
  expect([cutSide(), lines()]).toEqual(["Front", [true, true]]);

  await cutFrom("Top");
  expect([isTurned(), editor.side], "the canvas stays in 3D").toEqual([true, "top"]);
  await cutFrom("Off");
  expect([isTurned(), lines()]).toEqual([true, [false, false]]);
  // From below, the top is out of sight.
  turnBy(0, 0, { ...viewNow(), pitch: -0.5 });
  await cutFrom("Front");
  await cutFrom("Top");
  expect(editor.side).toBe("bottom");
  endLook();
});

test("slices with names have them again from their own side, and what cannot be turned says why", async () => {
  unfold(true);
  const named = CUBE.slices!.map((l) => ({ ...l, name: "back" }));
  loadSprite({ ...structuredClone(CUBE), slices: named }, "cube.json");
  await sleep(60);
  await cutFrom("Top");
  expect([editor.sprite.stack, editor.path]).toEqual(["down", slicePath(2)]);
  turnTo("front");
  expect(editor.sprite.slices!.map((l) => l.name)).toEqual(["back", "back"]);

  loadSprite({ ...structuredClone(CUBE), parts: [GONE] }, "cube.json");
  await sleep(60);
  const ways = host.querySelectorAll<HTMLButtonElement>('[aria-label="Cross-section"] button');
  expect([...ways].map((b) => [b.ariaLabel, b.disabled && b.title])).toEqual([
    ["Off", false],
    ["Front", false],
    ["Top", WHY],
    ["Side", WHY],
  ]);
});

test("each pixel is of the voxel a ray through it meets first, whole or cut, from any angle", () => {
  const v = voxelsOf(CUBE);
  const side = 60;
  const scale = 6.3;
  const cuts: (Section | null)[] = [null, { face: "back", at: 1 }, { face: "left", at: 2 }];
  for (const orbit of [
    { yaw: 0.6, pitch: 0.45 },
    { yaw: 2.4, pitch: -0.7 },
    { yaw: -1.1, pitch: 1.2 },
    { yaw: 4, pitch: 0.01 },
  ])
    for (const cut of cuts) {
      const { e, r, u } = axesOf(orbit);
      const { data } = renderVoxels(v, orbit, side, scale, [0, 0, 0], cut, 0);
      const drawn = new Uint32Array(data.buffer);
      const off: string[] = [];
      for (let y = 0; y < side; y++)
        for (let x = 0; x < side; x++) {
          const [sx, sy] = [(x + 0.5 - side / 2) / scale, (side / 2 - y - 0.5) / scale];
          const at = [0, 1, 2].map((i) => r[i] * sx + u[i] * sy) as [number, number, number];
          const met = surfaceAt(v, orbit, at, cut);
          // A hair past the surface, to be in the voxel and not on its face.
          const [px, py, pz] = met.map((c, i) => c - e[i] * 1e-6);
          const cell = [v.w / 2 + px, v.h / 2 - py, v.d / 2 + pz].map(Math.floor);
          const word = met === at ? 0 : voxelAt(v, cell[0], cell[1], cell[2]);
          const got = drawn[y * side + x];
          // Past a cut it is darker, so there only whether anything is met is compared.
          if (cut ? !!got !== !!word : got !== word) off.push(`${x},${y}`);
        }
      expect(off, `${orbit.yaw} ${orbit.pitch} ${cut?.face}`).toEqual([]);
    }
});

test("a solid block has no holes, turned or square on", () => {
  const solid = { ...CUBE, frames: [full("B")], slices: [{ frames: [full("B")] }] };
  const v = voxelsOf(solid);
  const side = 64;
  for (const yaw of [0, Math.PI / 4, Math.PI / 2, 2, Math.PI])
    for (const pitch of [0, 0.5, Math.PI / 2])
      for (const scale of [0.7, 4.5, 7]) {
        const { data } = renderVoxels(v, { yaw, pitch }, side, scale);
        for (let y = 0; y < side; y++) {
          const row = Array.from({ length: side }, (_, x) =>
            data[4 * (y * side + x) + 3] ? "#" : ".",
          );
          expect(row.join(""), `${yaw} ${pitch} ${scale}`).toMatch(/^\.*#*\.*$/);
        }
      }
});
