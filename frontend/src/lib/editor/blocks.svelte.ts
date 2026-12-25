import {
  allCells,
  depthOf,
  type Flip,
  flipBody,
  flipRows,
  readStamp,
  setPixels,
  stampCells,
  stampRows,
  TRANSPARENT,
} from "dab-core";

import { commit, commitNode, undoEdit } from "./history.svelte";
import {
  cellsNow,
  clipboard,
  dropFloat,
  emptySelection,
  floating,
  hasSelection,
  heldFloat,
  holdFloat,
  type Lift,
  picksNow,
  selection,
  setSelection,
  takes,
  takeUpSelect,
} from "./selection.svelte";
import { editor } from "./state.svelte";
import {
  activeNode,
  blocked,
  frameNow,
  goesThrough,
  gridsNow,
  pathKey,
  rowsNow,
  withGrids,
} from "./tree.svelte";

// What is done WITH a selection: move, wipe, copy, cut, paste, flip. Apart from
// selection.svelte.ts because undo has to let go of a float — so the selection
// sits below history, and the verbs that commit sit above it.

type Point = [number, number];

const painted = ({ ch }: { ch: string }) => ch !== TRANSPARENT;

/** The cells selected that are on the grid: a block half over the edge lost that half. */
function pointsPicked(): Point[] {
  const { w, h } = activeNode();
  return cellsNow().filter(([x, y]) => x >= 0 && y >= 0 && x < w && y < h);
}

const cornerOf = (pts: readonly Point[]) => ({
  x: Math.min(...pts.map(([x]) => x)),
  y: Math.min(...pts.map(([, y]) => y)),
});

/** A grid without what it gives up of those cells. */
const without = (rows: string[], pts: Point[]) =>
  setPixels(
    rows,
    pts.filter(([x, y]) => takes(rows, x, y)),
    TRANSPARENT,
  );

/** What a grid gives up of those cells, the ones it keeps left empty: as big a block, and lying the
 *  same, whichever grid it is out of. */
const stampOf = (rows: string[], pts: Point[]) =>
  readStamp(
    setPixels(
      rows,
      pts.filter(([x, y]) => !takes(rows, x, y)),
      TRANSPARENT,
    ),
    pts,
  );

/** Those cells lifted out of every grid the selection is of. */
const liftAll = (pts: Point[]): Lift[] =>
  gridsNow().map(({ path, rows }) => ({
    path,
    stamp: stampOf(rows, pts),
    base: without(rows, pts),
  }));

/** How many slices something was done on, to say; where only one was asked, nothing. */
const sayOn = (what: string, n: number) => {
  if (!goesThrough()) return;
  editor.status = `${what} on ${n} of ${depthOf(editor.sprite)} slices`;
};

/** The sprite with every lift put down at `x`, `y`, over what it was lifted from. */
const putDown = (lifts: Lift[], x: number, y: number) =>
  withGrids(lifts.map(({ path, stamp, base }) => ({ path, rows: stampCells(base, stamp, x, y) })));

/** Empty those cells of every grid. On how many there was something. */
function wipe(pts: Point[]): number {
  const grids = gridsNow();
  const next = grids.map(({ path, rows }) => ({ path, rows: without(rows, pts) }));
  const drawn = next.filter(({ rows }, i) => rows !== grids[i].rows).length;
  if (drawn) commit(withGrids(next));
  return drawn;
}

/** How big a block is, to say. */
export const sizeOf = (w: number, h: number, through = goesThrough()) =>
  `${w}×${h}${through ? `×${depthOf(editor.sprite)}` : ""}`;

/**
 * Take a floating paste back out — what Escape means while one floats.
 *
 * The paste and every shove of it are one undo entry, so cancelling IS undo,
 * plus letting go of the marquee that was tracking it. This is what makes
 * Escape mean CANCEL on both floating states (a turn, a paste) instead of
 * quietly baking one and cancelling the other.
 */
export function cancelPaste() {
  if (!floating.on) return;
  dropFloat();
  undoEdit();
  emptySelection();
}

/**
 * Shift the selection by a whole number of cells. The first call in a run lifts
 * and takes the single undo snapshot; the rest ride on it. A pasted block
 * arrives already floating, over a base that still has everything it covers.
 */
export function nudgeSelection(dx: number, dy: number) {
  if (!hasSelection() || blocked() || (dx === 0 && dy === 0)) return;
  let float = heldFloat();
  // A float lifted on another frame is baked there; this frame lifts its own.
  if (float && float.frame !== frameNow()) {
    dropFloat();
    float = null;
  }
  if (!float) {
    const pts = pointsPicked();
    if (!pts.length) return;
    const lifts = liftAll(pts);
    commit(withGrids(lifts.map(({ path, base }) => ({ path, rows: base }))));
    sayOn("moved", lifts.filter(({ stamp }) => stamp.cells.some(painted)).length);
    float = holdFloat({ lifts, ...cornerOf(pts), frame: frameNow() });
  }
  float.x += dx;
  float.y += dy;
  editor.sprite = putDown(float.lifts, float.x, float.y);
  editor.dirty = true;
  // The marquee travels with the pixels.
  const flash = selection.flash;
  setSelection(picksNow().map(([x, y, ch]) => [x + dx, y + dy, ch] as const));
  selection.flash = flash; // a move is not a fresh pick; don't re-flash it
}

/** Wipe the selected cells. */
export function deleteSelection() {
  if (!hasSelection() || blocked()) return;
  dropFloat();
  const drawn = wipe(pointsPicked());
  if (drawn) sayOn("deleted", drawn);
}

/** What copy and cut take: the selection, or the whole frame when nothing is
 *  selected — copying the last frame onto the next is the commonest copy in an
 *  animation, and it should not need ⌘A first. */
function copyTarget(): { pts: Point[]; what: string } {
  if (hasSelection()) {
    const { x0, y0, x1, y1 } = selection;
    return { pts: pointsPicked(), what: sizeOf(x1 - x0 + 1, y1 - y0 + 1) };
  }
  const { w, h } = activeNode();
  const deep = goesThrough() ? " of every slice" : "";
  return { pts: allCells(w, h), what: `frame ${frameNow() + 1}${deep}` };
}

/** Copy the selection, or the whole frame. False when there was nothing to take:
 *  stamps are matte, so a block of nothing would paste as nothing. */
export function copySelection(): boolean {
  const { pts, what } = copyTarget();
  const grids = gridsNow();
  const stamps = grids.map(({ path, rows }) => ({ path, stamp: stampOf(rows, pts) }));
  if (!stamps.some(({ stamp }) => stamp.cells.some(painted))) {
    editor.status = `nothing to copy — ${hasSelection() ? "the selection" : what} is empty`;
    editor.statusBad = true;
    return false;
  }
  clipboard.stamp = stampOf(rowsNow(), pts);
  clipboard.deep = goesThrough() ? stamps : null;
  ({ x: clipboard.x, y: clipboard.y } = cornerOf(pts));
  editor.status = `copied ${what}`;
  editor.statusBad = false;
  return true;
}

/** Copy, then wipe what was copied — the selection, or the whole frame. */
export function cutSelection() {
  if (blocked()) return;
  const { pts, what } = copyTarget();
  if (!copySelection()) return;
  dropFloat();
  wipe(pts);
  editor.status = `cut ${what}`;
}

/**
 * Put the clipboard down at the top-left of the current selection, or where it
 * was copied from if nothing is selected, and select it — so a paste lands ready
 * to be dragged into place.
 *
 * A paste FLOATS: the frame it lands on is kept as the float's base, so nudging
 * it puts back whatever it was covering a step ago. The pixels underneath are
 * only really gone once the float is dropped — deselect, select something else,
 * or draw. That is the floating selection every editor with a marquee has, and
 * it is what makes "land it, then shove it into place" safe: what you dragged
 * over is not yours and must survive being passed over.
 *
 * Moving your OWN selection is different and stays a lift: those pixels were
 * picked up, so the hole they leave is the point.
 *
 * What was copied through every slice goes back on the slices it came from, while the
 * selection still goes through them; else only the slice in hand gets its own.
 */
export function pasteClipboard(at?: { x: number; y: number }) {
  const stamp = clipboard.stamp;
  if (!stamp?.cells.length || blocked()) return;
  dropFloat();
  takeUpSelect();
  const x = at?.x ?? (hasSelection() ? selection.x0 : clipboard.x);
  const y = at?.y ?? (hasSelection() ? selection.y0 : clipboard.y);
  const deep = goesThrough() ? clipboard.deep : null;
  const stampAt = (path: string[]) =>
    deep ? deep.find((d) => pathKey(d.path) === pathKey(path))?.stamp : stamp;
  const grids = deep ? gridsNow() : [{ path: [...editor.path], rows: rowsNow() }];
  const lifts = grids.flatMap(({ path, rows }) => {
    const own = stampAt(path);
    return own ? [{ path, stamp: own, base: rows }] : [];
  });
  // One undo entry covers the paste and wherever it is shoved to afterwards.
  commit(putDown(lifts, x, y));
  holdFloat({ lifts, x, y, frame: frameNow() });
  floating.on = true;
  floating.frame = frameNow();
  setSelection(stamp.cells.map((c) => [x + c.dx, y + c.dy] as Point));
}

// ---------- flip ----------

/**
 * Mirror the selection in place, floating the result the way a MOVE floats:
 * these are your own pixels over their own hole, so there is nothing under
 * them to lose — the flip can be shoved into place on the same undo entry,
 * and one undo takes the whole thing back.
 *
 * The one transform the format calls free, finally applicable to pixels: it was
 * draw-time only (a part's `flip`), so the editor could MIRROR a wheel forever
 * and never flip the drawing of one.
 */
export function flipSelection(dir: Flip) {
  if (!hasSelection() || blocked()) return;
  dropFloat();
  const pts = pointsPicked();
  if (!pts.length) return;
  const lifts = liftAll(pts).map(({ stamp, ...rest }) => ({
    ...rest,
    stamp: readStamp(flipRows(stampRows(stamp), dir), allCells(stamp.w, stamp.h)),
  }));
  const { x, y } = cornerOf(pts);
  // A block picked by colour is of that colour still.
  const [[, , ch]] = picksNow();
  const only = picksNow().every((p) => p[2] === ch) ? ch : null;
  commit(putDown(lifts, x, y));
  holdFloat({ lifts, x, y, frame: frameNow() });
  setSelection(
    lifts.flatMap(({ stamp }) =>
      stamp.cells.filter(painted).map((c) => [x + c.dx, y + c.dy, only] as const),
    ),
  );
}

/**
 * Turn over every frame of the node being edited, a sprite's slices with it.
 *
 * Refused when the node carries parts: their placements would stay put while
 * the pixels under them mirrored, which is the subtree arithmetic this repo
 * keeps out of scope — the parts are flipped one by one instead.
 */
export function flipNode(dir: Flip): boolean {
  const node = activeNode();
  if (node.parts?.length) return false;
  commitNode((n) => flipBody(n, dir));
  return true;
}
