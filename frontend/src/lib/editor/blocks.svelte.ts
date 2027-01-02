import {
  allCells,
  depthOf,
  type FlatFlip,
  flipBody,
  flipRows,
  readStamp,
  stampRows,
  TRANSPARENT,
} from "dab-core";

import { strange } from "./decals.svelte";
import { commit, commitNode, undoEdit } from "./history.svelte";
import { cornerOf, lift, putDown, stampOf, under, withImages } from "./lift";
import {
  type Block,
  clipboard,
  dropFloat,
  emptySelection,
  floating,
  hasSelection,
  heldFloat,
  holdFloat,
  type Pick,
  picksNow,
  selection,
  setSelection,
  takeUpSelect,
} from "./selection.svelte";
import { editor } from "./state.svelte";
import {
  activeNode,
  blocked,
  frameNow,
  goesThrough,
  gridAt,
  gridsNow,
  offSlice,
  pathKey,
  rowsNow,
  sliceWord,
  withGrids,
} from "./tree.svelte";

// What is done WITH a selection: move, wipe, copy, cut, paste, flip. Apart from
// selection.svelte.ts because undo has to let go of a float — so the selection
// sits below history, and the verbs that commit sit above it.

const painted = ({ ch }: { ch: string }) => ch !== TRANSPARENT;

/** The cells selected that are on the grid: a block half over the edge lost that half. */
function picked(): Pick[] {
  const { w, h } = activeNode();
  return picksNow().filter(([x, y]) => x >= 0 && y >= 0 && x < w && y < h);
}

/** On how many grids in hand there was something in a block of its own. */
const drawnOn = (blocks: readonly Block[]) =>
  blocks.filter(({ stamp, image }) => !image && stamp.cells.some(painted)).length;

/** How many slices something was done on, to say; where only one was asked, nothing. */
const sayOn = (what: string, n: number) => {
  if (!goesThrough()) return;
  editor.status = `${what} on ${n} of ${depthOf(editor.sprite)} ${sliceWord()}s`;
};

/** Empty those cells of every grid. On how many there was something. */
function wipe(picks: Pick[]): number {
  const { blocks, bases } = lift(picks);
  if (bases.some(({ path, rows }) => rows !== gridAt(path).rows)) commit(withGrids(bases));
  return drawnOn(blocks);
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
    const picks = picked();
    if (!picks.length) return;
    const lifted = lift(picks);
    commit(withGrids(lifted.bases));
    sayOn("moved", drawnOn(lifted.blocks));
    float = holdFloat({ ...lifted, frame: frameNow() });
  }
  for (const b of float.blocks) {
    b.x += b.image?.col ? -dx : dx;
    b.y += b.image?.row ? -dy : dy;
  }
  editor.sprite = withGrids(putDown(float));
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
  const drawn = wipe(picked());
  if (drawn) sayOn("deleted", drawn);
}

/** What copy and cut take: the selection, or the whole frame when nothing is
 *  selected — copying the last frame onto the next is the commonest copy in an
 *  animation, and it should not need ⌘A first. */
function copyTarget(): { picks: Pick[]; what: string } {
  if (hasSelection()) {
    const { x0, y0, x1, y1 } = selection;
    return { picks: picked(), what: sizeOf(x1 - x0 + 1, y1 - y0 + 1) };
  }
  const { w, h } = activeNode();
  const deep = goesThrough() ? ` of every ${sliceWord()}` : "";
  return { picks: allCells(w, h), what: `frame ${frameNow() + 1}${deep}` };
}

/** Copy the selection, or the whole frame. False when there was nothing to take:
 *  stamps are matte, so a block of nothing would paste as nothing. */
export function copySelection(): boolean {
  const { picks, what } = copyTarget();
  const grids = gridsNow();
  const stamps = grids.map(({ path, rows }) => ({ path, stamp: stampOf(rows, picks) }));
  if (!stamps.some(({ stamp }) => stamp.cells.some(painted))) {
    editor.status = `nothing to copy — ${hasSelection() ? "the selection" : what} is empty`;
    editor.statusBad = true;
    return false;
  }
  clipboard.stamp = stampOf(rowsNow(), picks);
  clipboard.deep = goesThrough() ? stamps : null;
  ({ x: clipboard.x, y: clipboard.y } = cornerOf(picks));
  editor.status = `copied ${what}`;
  editor.statusBad = false;
  return true;
}

/** Copy, then wipe what was copied — the selection, or the whole frame. */
export function cutSelection() {
  if (blocked()) return;
  const { picks, what } = copyTarget();
  if (!copySelection()) return;
  dropFloat();
  wipe(picks);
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
  const why = stamp.cells.map(({ ch }) => strange(ch)).find(Boolean);
  if (why) {
    editor.status = why;
    editor.statusBad = true;
    return;
  }
  dropFloat();
  if (offSlice()) editor.looked = null;
  takeUpSelect();
  const x = at?.x ?? (hasSelection() ? selection.x0 : clipboard.x);
  const y = at?.y ?? (hasSelection() ? selection.y0 : clipboard.y);
  const deep = goesThrough() ? clipboard.deep : null;
  const stampAt = (path: string[]) =>
    deep ? deep.find((d) => pathKey(d.path) === pathKey(path))?.stamp : stamp;
  const grids = deep ? gridsNow() : [{ path: [...editor.path], rows: rowsNow() }];
  const blocks = withImages(
    grids.flatMap(({ path }) => {
      const own = stampAt(path);
      return own ? [{ path, stamp: own, x, y }] : [];
    }),
  );
  const float = { blocks, bases: under(blocks), frame: frameNow() };
  // One undo entry covers the paste and wherever it is shoved to afterwards.
  commit(withGrids(putDown(float)));
  holdFloat(float);
  floating.on = true;
  floating.frame = frameNow();
  setSelection(stamp.cells.map((c) => [x + c.dx, y + c.dy] as const));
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
export function flipSelection(dir: FlatFlip) {
  if (!hasSelection() || blocked()) return;
  dropFloat();
  const picks = picked();
  if (!picks.length) return;
  const { bases, ...lifted } = lift(picks);
  const blocks = lifted.blocks.map(({ stamp, ...rest }) => ({
    ...rest,
    stamp: readStamp(flipRows(stampRows(stamp), dir), allCells(stamp.w, stamp.h)),
  }));
  // A block picked by colour is of that colour still.
  const [[, , ch]] = picks;
  const only = picks.every((p) => p[2] === ch) ? ch : null;
  commit(withGrids(putDown({ blocks, bases })));
  holdFloat({ blocks, bases, frame: frameNow() });
  setSelection(
    blocks
      .filter(({ image }) => !image)
      .flatMap(({ stamp, x, y }) =>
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
export function flipNode(dir: FlatFlip): boolean {
  const node = activeNode();
  if (node.parts?.length) return false;
  commitNode((n) => flipBody(n, dir));
  return true;
}
