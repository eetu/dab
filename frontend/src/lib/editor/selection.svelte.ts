import {
  allChars,
  charPoints,
  type MirrorImage,
  rectPoints,
  shapePoints,
  type Stamp,
  TRANSPARENT,
} from "dab-core";
import { SvelteMap } from "svelte/reactivity";

import { editor, SELECTING } from "./state.svelte";
import {
  activeNode,
  frameNow,
  type Grid,
  gridsNow,
  offSlice,
  onSlices,
  rowsInSight,
  rowsNow,
} from "./tree.svelte";

// A selection is a set of cells, not a rectangle: clicking a shape selects the
// connected run under the cursor, which is rarely box-shaped. The bounds come
// along for the marquee to draw and for a paste to know where the block sits.
//
// Moving is a LIFT and a PUT-DOWN. On the first pixel of travel the selected
// cells are cleared from the frame and kept as a stamp; every later step puts
// that stamp down on the cleared frame at a new offset. So the undo stack gets
// one entry for a whole drag — the state before the block moved — and the frame
// is never a half-moved mess.
//
// On a sprite in depth it can go through every slice (`editor.through`): the same
// cells, of each. Which slices is asked when a verb runs, so the cells stay flat. Picked by
// colour, a cell says which: where another slice has another colour there, that one stays.

type Cells = SvelteMap<string, string | null>;
/** A cell to select, and the colour it is picked for if that is all there is to take of it. */
export type Pick = readonly [x: number, y: number, ch?: string | null];

const key = (x: number, y: number) => `${x},${y}`;

export const selection = $state({
  /** "x,y" of every selected cell, and the colour it was picked for, null for whatever is in it.
   *  Empty means no selection. */
  cells: new SvelteMap() as Cells,
  x0: 0,
  y0: 0,
  x1: 0,
  y1: 0,
  /** Ticks up on every fresh selection: the canvas flashes what just got picked,
   *  because a one-pixel dashed outline is easy to miss on a dense sprite. */
  flash: 0,
});

/** What was lifted out of one grid, and where on it that is now. As an `image` of what is in hand
 *  it goes the way a mirror image does. */
export type Block = {
  path: string[];
  stamp: Stamp;
  x: number;
  y: number;
  image: MirrorImage | null;
};
type Float = { blocks: Block[]; bases: Grid[]; frame: number };

/** The lifted block mid-move, the grids it was lifted out of, and which frame
 *  of the strip that was — a base re-stamped onto another frame overwrites it. */
let float: Float | null = null;

export const heldFloat = (): Float | null => float;

/** Float blocks that have just been put down: the next nudge re-stamps them over
 *  `bases` instead of opening another undo entry. */
export function holdFloat(next: Float): Float {
  float = next;
  return next;
}

/**
 * Whether the float is a PASTE, rather than a lift.
 *
 * Only a paste is sitting over art that is not its own — a move and a turn both
 * carry a base the block was lifted out of, so there is nothing underneath them
 * to lose. So only a paste has anything to say, and it is the only one that
 * changes how the marquee looks.
 */
export const floating = $state({ on: false, frame: 0 });

/** Whether a paste floats on the frame being looked at. Stepping away leaves it
 *  floating on its own frame, and the cue goes with it: the chip and the accent
 *  ants are about what is on screen. */
export const pasteFloating = () => floating.on && floating.frame === frameNow();

/** What was copied, and where its top-left sat — where a paste lands when
 *  nothing is selected, so a frame copied onto the next one lines up. `deep`: of each
 *  slice, where it was copied through them; `stamp` is then of the one in hand. */
export const clipboard = $state({
  stamp: null as Stamp | null,
  deep: null as { path: string[]; stamp: Stamp }[] | null,
  x: 0,
  y: 0,
});

export const hasSelection = () => selection.cells.size > 0;
export const isSelected = (x: number, y: number) => selection.cells.has(key(x, y));

const picksOf = (cells: Cells) =>
  [...cells].map(([k, ch]) => {
    const [x, y] = k.split(",").map(Number);
    return [x, y, ch] as [number, number, string | null];
  });

/** The cells selected, each with the colour it was picked for. */
export const picksNow = () => picksOf(selection.cells);

/** The cells selected. */
export const cellsNow = () => picksNow().map(([x, y]) => [x, y] as [number, number]);

/** Whether a grid gives up what it has in a cell: picked for a colour, only that colour. */
export const gives = (rows: readonly string[], [x, y, ch]: Pick): boolean =>
  // A colour renamed since is no colour to go by.
  !ch || rows[y]?.[x] === ch || !allChars(activeNode()).has(ch);

/** Whether a grid gives up a cell that is selected. */
export const takes = (rows: readonly string[], x: number, y: number): boolean =>
  gives(rows, [x, y, selection.cells.get(key(x, y))]);

/** Have a tool that selects in hand, before what it takes is asked. */
export function takeUpSelect() {
  if (!SELECTING.includes(editor.tool)) editor.tool = "select";
}

export function setSelection(points: Iterable<Pick>) {
  const cells: Cells = new SvelteMap();
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y, ch = null] of points) {
    cells.set(key(x, y), ch);
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  selection.cells = cells;
  if (cells.size) {
    takeUpSelect();
    selection.x0 = x0;
    selection.y0 = y0;
    selection.x1 = x1;
    selection.y1 = y1;
    selection.flash++;
  }
}

/**
 * Clicking picks the whole connected SHAPE under it, whatever colours are in it:
 * what you point at is an object, not a colour. Fill's one-character rule would
 * hand back a highlight and leave the body it sits on behind.
 *
 * A click on empty space drops the selection instead of selecting the emptiness.
 * Nobody clicks the background meaning "select that", and every editor with a
 * marquee already reads a click on nothing as "never mind".
 *
 * `toggle` is Shift: the shape joins what is selected, or leaves it.
 */
export function selectShapeAt(x: number, y: number, toggle = false) {
  dropFloat();
  const shape = shapePoints(rowsInSight(), x, y);
  if (!toggle) return setSelection(shape);
  const cells: Cells = new SvelteMap(selection.cells);
  const leaves = isSelected(x, y);
  for (const p of shape) leaves ? cells.delete(key(...p)) : cells.set(key(...p), null);
  setSelection(picksOf(cells));
}

/** Every shape any of `cells` is in, joining what is selected if `add`. */
export function selectShapes(cells: Iterable<readonly [number, number]>, add = false) {
  dropFloat();
  const rows = rowsInSight();
  const got: Cells = new SvelteMap(add ? selection.cells : []);
  for (const [x, y] of cells)
    if (!got.has(key(x, y))) for (const p of shapePoints(rows, x, y)) got.set(key(...p), null);
  setSelection(picksOf(got));
}

/** Every cell of one character on the frame being drawn, connected or not —
 *  the scattered highlight a shape click cannot reach. Nothing for empty, the
 *  way a click on nothing selects nothing. Through the slices, that colour alone of each. */
export function selectColour(ch: string) {
  dropFloat();
  takeUpSelect();
  setSelection(
    gridsNow().flatMap(({ rows }) => charPoints(rows, ch).map(([x, y]): Pick => [x, y, ch])),
  );
}

/** How many cells of a character that would be, whatever tool is in hand: it takes up Select. */
export const cellsOf = (ch: string): number =>
  gridsNow(editor.through && onSlices()).reduce(
    (n, { rows }) => n + charPoints(rows, ch).length,
    0,
  );

export const selectColourAt = (x: number, y: number) =>
  selectColour(rowsInSight()[y]?.[x] ?? TRANSPARENT);

type Cell = { x: number; y: number };

/** The box between two cells, as far as it is on the grid; null where it is all off it. */
export function boxOn(a: Cell, b: Cell) {
  const { w, h } = activeNode();
  const x0 = Math.max(0, Math.min(a.x, b.x));
  const y0 = Math.max(0, Math.min(a.y, b.y));
  const x1 = Math.min(w - 1, Math.max(a.x, b.x));
  const y1 = Math.min(h - 1, Math.max(a.y, b.y));
  return x0 <= x1 && y0 <= y1 ? { x0, y0, x1, y1 } : null;
}

/** The cells of a box, either corner of which may be off the grid; joining what is
 *  selected if `add`. */
export function selectBox(from: Cell, to: Cell, opaqueOnly = false, add = false) {
  dropFloat();
  const rows = rowsInSight();
  const box = boxOn(from, to);
  const pts = box ? rectPoints(box.x0, box.y0, box.x1, box.y1, true) : [];
  setSelection([
    ...(add ? picksNow() : []),
    ...pts.filter(([x, y]) => !opaqueOnly || (rows[y]?.[x] ?? TRANSPARENT) !== TRANSPARENT),
  ]);
}

export function selectAll() {
  dropFloat();
  if (offSlice()) editor.looked = null;
  takeUpSelect();
  const { w, h } = activeNode();
  setSelection(rectPoints(0, 0, w - 1, h - 1, true));
}

/** Take every slice, or the one in hand. The cells selected stay so, but for those of a colour
 *  that only other slices have there. */
export function setThrough(on: boolean) {
  dropFloat();
  editor.through = on;
  if (on || !hasSelection()) return;
  const rows = rowsNow();
  setSelection(picksNow().filter(([x, y]) => takes(rows, x, y)));
}

/** Nothing selected; a float is the caller's to bake or put back. */
export const emptySelection = () => {
  selection.cells = new SvelteMap();
};

export function clearSelection() {
  dropFloat();
  emptySelection();
}

/**
 * Let go of the block being moved, and bake it. The pixels are already in the
 * frame either way — the float only holds the frame to re-stamp onto, so the
 * NEXT step can move the block again without stacking a fresh undo entry per
 * pixel of travel, and (after a paste) without the first step having eaten what
 * it landed on.
 *
 * Which is why this is the moment a paste stops being undoable by moving it:
 * deselect, select something else, or draw, and what it covered is gone.
 */
export function dropFloat() {
  float = null;
  floating.on = false;
}

/** Bake a floating paste where it sits, and stop saying so. The marquee stays:
 *  letting go of the float is not letting go of what is selected. */
export const dropPaste = dropFloat;

/** Whether the selection is a block on the move, on the frame in sight: put down, but
 *  with what is under it still kept. */
export const afloat = () => float?.frame === frameNow();

/**
 * The gesture in progress on the canvas, if any, and how to abandon it.
 *
 * Registered by the canvas while a marquee, stroke or part-drag is live, so the
 * app-level Escape can abort a drag without owning its state. First rung of the
 * Escape ladder: abort the drag → cancel the float → deselect.
 */
export const gesture = $state({ abort: null as (() => void) | null });
