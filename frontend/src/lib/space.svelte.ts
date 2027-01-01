import {
  cutOf,
  depthOf,
  isAbout,
  levelOf,
  opposite,
  type Side,
  sideOfWay,
  SIDES,
  sliceFrom,
  voxelsOf,
  type Way,
  wayFrom,
  wayOf,
} from "dab-core";

import {
  editor,
  isHidden,
  lookAtSlice,
  noNeighbours,
  partAt,
  resolvePart,
  shownFrame,
  shownVariant,
  stageSlice,
  turnTo,
  upright,
} from "./editor.svelte";
import { panels } from "./panels.svelte";
import {
  cell,
  fitStage,
  fitZoom,
  larger,
  middle,
  panBy,
  smaller,
  viewport,
  zoomBy,
} from "./viewport.svelte";
import { axesOf, gridOn, type Lay, layersOf, type Orbit, type Section, shows } from "./voxels";

// The stage in depth: a sprite with slices turns on the canvas itself, from the side it is drawn
// from to the next, so where a side is in the thing is seen and not worked out. Square on to a side
// the flat canvas is back. Between the sides the whole is looked at, or cut at the slice in hand: the
// flat canvas then lies on the cut (`layNow`), and every tool works there as it does square on.

/** Looked at square on, from each side. */
export const SQUARE: Record<Side, Orbit> = {
  front: { yaw: 0, pitch: 0 },
  right: { yaw: Math.PI / 2, pitch: 0 },
  back: { yaw: Math.PI, pitch: 0 },
  left: { yaw: -Math.PI / 2, pitch: 0 },
  top: { yaw: 0, pitch: Math.PI / 2 },
  bottom: { yaw: 0, pitch: -Math.PI / 2 },
};

/** Which way each side is, as `Orbit` turns: to its right, up and to its front. */
export const TOWARD: Record<Side, readonly [number, number, number]> = {
  right: [1, 0, 0],
  left: [-1, 0, 0],
  top: [0, 1, 0],
  bottom: [0, -1, 0],
  front: [0, 0, 1],
  back: [0, 0, -1],
};

/** Its front, its right and its top at once, for a look at the whole. */
const CORNER: Orbit = { yaw: 0.6, pitch: 0.45 };

/** ms a turn takes, and the flat canvas to come through after it. */
const TURN = 320;
const REVEAL = 120;
/** Radians a pixel dragged; and px dragged from the flat canvas until the whole is in sight. */
const DRAG = 0.012;
const OUT = 80;
/** Let go no farther than this off square on to a side, it turns to that: the cosine of 15°. */
const CATCH = Math.cos(Math.PI / 12);
/** A cut that shows less of itself than this is too near edge on to be drawn on: 12°. */
const EDGE = Math.sin(Math.PI / 15);

/** How it is shown: turned so, that many pixels a voxel, that far off the pane's middle. */
export type View = Orbit & { scale: number; tx: number; ty: number };

export const space = $state({
  /** The way it is turned, or null for the flat canvas. */
  view: null as View | null,
  /** 0 in the art's own colours, as the flat canvas is, to 1, lit. */
  light: 1,
  /** Looked at from between the sides, and not on its way to one. */
  looking: false,
  /** Seen without what is before the slice the canvas is at, here and in the 3D panel. */
  cut: false,
  /** Dragged to near this side, which it turns to if let go. */
  catching: null as Side | null,
  /** Square on again, giving way to the flat canvas. */
  leaving: false,
});

export const isTurned = (): boolean => !!space.view && space.looking;

/** How it is turned, whether that is on the flat canvas or not. */
export const orbitNow = (): Orbit => space.view ?? SQUARE[editor.side];

/** The voxels of what is open, the frame and colours on show: read again only once those change, so
 *  whoever turns it gets the same ones at every step. */
const solid = $derived(
  voxelsOf(upright(), {
    resolve: resolvePart,
    variant: shownVariant(),
    hidden: isHidden,
    frame: shownFrame(),
  }),
);
export const voxelsNow = () => solid;

/** The part in hand alone, where it is among `voxelsNow()`; null with none in hand, as it plays, or with
 *  what covers it left solid. */
const alone = $derived.by(() => {
  const { path } = editor;
  if (editor.playing || !panels.clear || !partAt(path)) return null;
  return voxelsOf(upright(), {
    resolve: resolvePart,
    variant: shownVariant(),
    hidden: (p) => isHidden(p) || path.some((name, i) => p[i] !== name),
    frame: shownFrame(),
  });
});
export const partNow = () => alone;

/** The box of the sprite's own grid and slices among `voxelsNow()`, which its parts may reach out of. */
export const ownBox = () => {
  const { w, h, slices: _ } = editor.sprite;
  const own = cutOf(wayOf(editor.sprite), w, h, depthOf(editor.sprite));
  return { x: solid.x, y: solid.y, z: solid.z, w: own.w, h: own.h, d: own.d };
};

/** How many layers of a cut from the way it is sliced come before the sprite's own slices. */
export const layersBefore = (): number => {
  const way = wayNow();
  const own = ownBox();
  if (way === "down") return own.y;
  return way === "left" ? solid.w - own.w - own.x : solid.d - own.d - own.z;
};

/** All of it as it is drawn from this side: how many slices there are with those its parts reach out
 *  to, and how many of those come before the sprite's own. */
export const reachNow = () => {
  const deep = layersOf(solid, wayNow());
  const before = layersBefore();
  const behind = deep - before - depthOf(editor.sprite);
  return { deep, before: isAbout(editor.side) ? behind : before };
};

/** The cut at the slice in hand, or where the part in hand begins. */
export const sectionNow = (): Section | null =>
  levelOf(editor.path) !== null
    ? null
    : {
        face: wayNow(),
        at: layersBefore() + sliceFrom(editor.sprite, editor.side, stageSlice()),
      };

/** Where the grid in hand lies on a sprite looked at, to be drawn on: only on a cut that is turned
 *  enough toward the viewer. */
export function layNow(): (Lay & Pick<View, "scale" | "tx" | "ty">) | null {
  const { view, cut } = space;
  const section = cut && isTurned() && sectionNow();
  if (!view || !section) return null;
  const lay = gridOn(voxelsNow(), view, SQUARE[editor.side], section);
  return shows(lay) < EDGE ? null : { ...lay, scale: view.scale, tx: view.tx, ty: view.ty };
}

const flat = (): Omit<View, "yaw" | "pitch"> => ({
  scale: cell(),
  tx: viewport.tx,
  ty: viewport.ty,
});

/** How it is shown now, to turn on from. */
export const viewNow = (): View => ({ ...orbitNow(), ...(space.view ?? flat()) });

/** The whole of it in the pane, whichever way it is turned about its height. No closer than the
 *  flat canvas is, so it does not leap at you. */
function whole(): Omit<View, "yaw" | "pitch"> {
  const { w, h, d } = voxelsNow();
  const across = Math.hypot(w, d);
  const { yaw: _, pitch } = CORNER;
  const high = h * Math.cos(pitch) + across * Math.sin(pitch);
  return { scale: Math.min(cell(), fitZoom(across, high)), tx: 0, ty: middle() };
}

let running = 0;
/** What there is at the end of the turn now on its way. */
let arrive = endLook;

/** On its way somewhere, it is there at once. */
export function hurry() {
  if (!running) return;
  cancelAnimationFrame(running);
  running = 0;
  arrive();
}

/** The flat canvas, now. */
export function endLook() {
  cancelAnimationFrame(running);
  running = 0;
  Object.assign(space, {
    ...{ view: null, light: 1, looking: false, catching: null, leaving: false },
  });
}

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The nearest way round to `yaw` from `from`. */
const near = (yaw: number, from: number) =>
  yaw + Math.round((from - yaw) / (2 * Math.PI)) * 2 * Math.PI;

/** Turn it from `from`, `lit` so far, to `to`; then `done`. Where the flat canvas is by now is
 *  where it ends, since each side has a size and a fit of its own. */
function turnOver(
  from: View,
  lit: number,
  to: Orbit,
  end: number,
  done: () => void,
  where: typeof flat = flat,
) {
  cancelAnimationFrame(running);
  arrive = end ? done : endLook;
  const yaw = near(to.yaw, from.yaw);
  Object.assign(space, {
    ...{ view: from, light: lit, looking: end > 0, catching: null, leaving: false },
  });
  let began = -1;
  const step = (now: number) => {
    if (began < 0) began = now;
    const t = Math.min(1, (now - began) / TURN);
    const k = t * t * (3 - 2 * t);
    const by = (a: number, b: number) => a + (b - a) * k;
    const { scale, tx, ty } = where();
    space.view = {
      yaw: by(from.yaw, yaw),
      pitch: by(from.pitch, to.pitch),
      scale: by(from.scale, scale),
      tx: by(from.tx, tx),
      ty: by(from.ty, ty),
    };
    space.light = Math.max(by(lit, end), Math.sin(Math.PI * k));
    if (t < 1) running = requestAnimationFrame(step);
    else done();
  };
  running = requestAnimationFrame(step);
}

/** Turn it to `side` and draw on it there. */
export function face(side: Side) {
  const lit = space.view ? space.light : 0;
  const from = viewNow();
  if (side === editor.side && !space.view) return;
  turnTo(side);
  if (editor.side !== side) return;
  if (still()) return endLook();
  turnOver(from, lit, SQUARE[side], 0, () => {
    space.leaving = true;
    const began = performance.now();
    const wait = (now: number) => {
      if (now - began < REVEAL) running = requestAnimationFrame(wait);
      else endLook();
    };
    running = requestAnimationFrame(wait);
  });
}

/** Look at the whole from over its corner, or go back to the side drawn on. */
export function lookAtWhole() {
  if (isTurned()) return face(editor.side);
  const lit = space.view ? space.light : 0;
  const from = viewNow();
  const to = whole();
  const there = () => turnBy(0, 0, { ...CORNER, ...to });
  if (still()) return there();
  turnOver(from, lit, CORNER, 1, there, () => to);
}

/** The side it is as good as square on to, turned so. */
function sideNear(orbit: Orbit): Side | null {
  const { e } = axesOf(orbit);
  const along = (side: Side) => TOWARD[side].reduce((sum, a, i) => sum + a * e[i], 0);
  return SIDES.find((side) => along(side) > CATCH) ?? null;
}

/** Turn it by a drag of `dx`, `dy` pixels since it was `from`; `out`, off the flat canvas, going
 *  back from it until the whole is in sight. */
export function turnBy(dx: number, dy: number, from: View, out = false) {
  cancelAnimationFrame(running);
  running = 0;
  const most = Math.PI / 2;
  const { scale, tx, ty } = out ? whole() : from;
  const k = Math.min(1, Math.hypot(dx, dy) / OUT);
  const by = (a: number, b: number) => a + (b - a) * k;
  Object.assign(space, {
    view: {
      yaw: from.yaw + dx * DRAG,
      pitch: Math.max(-most, Math.min(most, from.pitch + dy * DRAG)),
      scale: by(from.scale, scale),
      tx: by(from.tx, tx),
      ty: by(from.ty, ty),
    },
    light: 1,
    looking: true,
    catching: null,
    leaving: false,
  });
  if (space.view) space.catching = sideNear(space.view);
}

// What zooms and moves the canvas does it to what is on it: the flat one, or the look at the whole,
// after which the flat one is as it was left.

/** Zoomed by `factor` about the point `at` of the pane, or about its middle. */
export function zoomView(factor: number, at: { x: number; y: number } | null) {
  const v = space.view;
  if (!v || !isTurned()) return zoomBy(factor, at);
  const scale = Math.max(0.25, Math.min(64, v.scale * factor));
  const k = scale / v.scale;
  const x = at ? at.x - viewport.paneW / 2 : 0;
  const y = at ? at.y - viewport.paneH / 2 : 0;
  space.view = { ...v, scale, tx: x - (x - v.tx) * k, ty: y - (y - v.ty) * k };
}
export function panView(dx: number, dy: number) {
  const v = space.view;
  if (!v || !isTurned()) return panBy(dx, dy);
  space.view = { ...v, tx: v.tx + dx, ty: v.ty + dy };
}
export function fitView() {
  if (space.view && isTurned()) space.view = { ...space.view, ...whole() };
  else fitStage();
}
/** Screen pixels a cell, as shown. */
export const zoomNow = (): number => (space.view && isTurned() ? space.view.scale : cell());
export const zoomIn = () => zoomView(larger(zoomNow()), null);
export const zoomOut = () => zoomView(smaller(zoomNow()), null);

/** The drag is over: near a side it turns square on to that, to be drawn on, and else it stays. */
export function letGo() {
  if (space.catching) face(space.catching);
}

/** The way its slices go from the side looked at. */
export const wayNow = () => wayFrom(editor.side);

/** Why the slices either side do not show now, or null. */
export const noBeside = (): string | null =>
  isTurned() ? "the slices either side show on a side: press an end of the axes" : noNeighbours();

/** Cut it open along the slices that go `way`, or make it whole. What is cut is what is drawn on, so
 *  another way turns the canvas with it: to the side that faces you, in 3D. */
export function cutFrom(way: Way | null) {
  if (way && way !== wayNow()) {
    const { e } = axesOf(orbitNow());
    const facing = (side: Side) => TOWARD[side].reduce((sum, a, i) => sum + a * e[i], 0);
    const one = sideOfWay(way);
    const side = isTurned() && facing(one) < 0 ? opposite(one) : one;
    if (isTurned()) turnTo(side);
    else face(side);
    if (editor.side !== side) return;
    if (!partAt(editor.path)) lookAtSlice(depthOf(editor.sprite) >> 1);
  }
  // There is nothing before the front to cut away.
  if (way && !stageSlice()) lookAtSlice(depthOf(editor.sprite) >> 1);
  space.cut = way !== null;
}
