import { type Side, SIDES, voxelsOf, wayFrom } from "dab-core";

import {
  editor,
  pathKey,
  resolvePart,
  shownFrame,
  shownVariant,
  turnTo,
  upright,
} from "./editor.svelte";
import { cell, fitZoom, middle, viewport } from "./viewport.svelte";
import { axesOf, type Orbit } from "./voxels";

// The stage in depth: a sprite with slices turns on the canvas itself, from the side it is drawn
// from to the next, so where a side is in the thing is seen and not worked out. Square on to a side
// the flat canvas is back and every tool works; anywhere between it is only looked at.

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

/** How it is shown: turned so, that many pixels a voxel, that far off the pane's middle. */
export type View = Orbit & { scale: number; tx: number; ty: number };

export const space = $state({
  /** The way it is turned, or null for the flat canvas. */
  view: null as View | null,
  /** 0 in the art's own colours, as the flat canvas is, to 1, lit. */
  light: 1,
  /** Looked at from between the sides, where nothing can be drawn, and not on its way to one. */
  looking: false,
  /** Dragged to near this side, which it turns to if let go. */
  catching: null as Side | null,
  /** Drawn coarser, to keep up. */
  moving: false,
  /** Square on again, giving way to the flat canvas. */
  leaving: false,
});

export const isTurned = (): boolean => !!space.view && space.looking;

/** How it is turned, whether that is on the flat canvas or not. */
export const orbitNow = (): Orbit => space.view ?? SQUARE[editor.side];

/** The voxels of what is open, the frame and colours on show. */
export const voxelsNow = () =>
  voxelsOf(upright(), {
    resolve: resolvePart,
    variant: shownVariant(),
    hidden: (path) => !!editor.hidden[pathKey(path)],
    frame: shownFrame(),
  });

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
    ...{ view: null, light: 1, looking: false, catching: null, moving: false, leaving: false },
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
    ...{ view: from, light: lit, looking: end > 0, catching: null, moving: true, leaving: false },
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
    space.moving = false;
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
    moving: dx !== 0 || dy !== 0,
    leaving: false,
  });
  if (space.view) space.catching = sideNear(space.view);
}

/** Zoomed by `factor` about a point `x`, `y` px from the pane's middle; and moved. The flat canvas
 *  keeps the zoom it is drawn on at. */
export function zoomLook(factor: number, x: number, y: number) {
  const v = space.view;
  if (!v) return;
  const scale = Math.max(0.25, Math.min(64, v.scale * factor));
  const k = scale / v.scale;
  space.view = { ...v, scale, tx: x - (x - v.tx) * k, ty: y - (y - v.ty) * k };
}
export function panLook(dx: number, dy: number) {
  const v = space.view;
  if (v) space.view = { ...v, tx: v.tx + dx, ty: v.ty + dy };
}

/** The drag is over: near a side it turns square on to that, to be drawn on, and else it stays. */
export function letGo() {
  space.moving = false;
  if (space.catching) face(space.catching);
}

/** The way its slices go from the side looked at. */
export const wayNow = () => wayFrom(editor.side);
