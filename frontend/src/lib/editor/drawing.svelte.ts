import {
  depthOf,
  ellipsePoints,
  floodPoints,
  linePoints,
  rectPoints,
  setPixels,
  TRANSPARENT,
} from "dab-core";

import { drawDecals, isUnderDecal, rowsShown, strange } from "./decals.svelte";
import { imagesHere, onBothHalves } from "./halves";
import { commit } from "./history.svelte";
import { inkNow, takeInk } from "./inks";
import { perspective } from "./perspective.svelte";
import { clearSelection, dropFloat, setThrough, takeUpSelect } from "./selection.svelte";
import { editor, type More, SELECTING, type Tool, type ToolEntry } from "./state.svelte";
import {
  activeNode,
  blocked,
  decalsNow,
  frameNow,
  goesThrough,
  noThrough,
  onSlices,
  rowsNow,
  sliceWord,
  withFrame,
} from "./tree.svelte";
import { turning } from "./turn.svelte";

/** What a tool paints with — the eraser is a pencil loaded with transparent. */
const inkFor = (tool: Tool): string => (tool === "eraser" ? TRANSPARENT : inkNow());

/** The pixels a drag would paint, for the live preview and for the commit. */
export function strokePoints(
  tool: Tool,
  from: { x: number; y: number },
  to: { x: number; y: number },
  filled: boolean,
): [number, number][] {
  switch (tool) {
    case "line":
      return linePoints(from.x, from.y, to.x, to.y);
    case "rect":
      return rectPoints(from.x, from.y, to.x, to.y, filled);
    case "ellipse":
      return ellipsePoints(from.x, from.y, to.x, to.y, filled);
    default:
      return linePoints(from.x, from.y, to.x, to.y);
  }
}

/** A stroke begun that has changed nothing yet: its step to undo is still to be taken. */
let begun = false;

/**
 * Paint a stroke. `fresh` starts a new undo step; the rest of a drag folds into
 * it, so dragging the pencil across the sprite is one undo and not two hundred. With the
 * mirror on it goes on the other half too, but not where `onto` says no to what is there. Decals
 * go only on what is drawn.
 */
export function paint(
  points: Iterable<readonly [number, number]>,
  fresh: boolean,
  onto?: (ch: string) => boolean,
) {
  if (blocked()) return;
  // Drawing lets go of a floating block. Keeping the float would leave the next
  // nudge stamping onto a base taken before the stroke, which would put back
  // what was under it and rub the stroke out.
  if (fresh) {
    dropFloat();
    begun = true;
  }
  const why = strange(inkFor(editor.tool));
  if (why) {
    editor.status = why;
    editor.statusBad = true;
    return;
  }
  const rows = rowsNow();
  const under = decalsNow() === null ? null : activeNode().frames[frameNow()];
  const has = (x: number, y: number) => (under?.[y]?.[x] ?? TRANSPARENT) !== TRANSPARENT;
  const asked = [...points];
  const cells = asked.filter(([x, y]) => !under || has(x, y));
  if (fresh && asked.length && !cells.length) {
    editor.status = "decals go only on what is drawn";
    editor.statusBad = true;
  }
  const drawn = setPixels(rows, cells, inkFor(editor.tool));
  const next = onBothHalves(drawn === rows ? editor.sprite : withFrame(drawn), cells, onto);
  if (next === editor.sprite) return;
  if (begun) commit(next);
  else {
    editor.sprite = next;
    editor.dirty = true;
  }
  begun = false;
  if (cells.some(([x, y]) => isUnderDecal(x, y)))
    editor.status = `${editor.variant} has a decal over this: D draws on the decals`;
}

/** What Fill goes by: as it is seen where decals are drawn, so that they fill a panel of what is under
 *  them. */
const filling = () => (decalsNow() === null ? rowsNow() : rowsShown());

/** Fill what is connected and of one colour. */
export function fillAt(x: number, y: number) {
  const rows = filling();
  const was = rows[y]?.[x];
  paint(floodPoints(rows, x, y), true, (ch) => ch === was);
}

/** What a fill there would colour, its mirror images too: nothing where that changes nothing. */
export function fillPreview(x: number, y: number): [number, number][] {
  const rows = filling();
  const was = rows[y]?.[x];
  if (was === undefined || was === inkNow()) return [];
  const cells = floodPoints(rows, x, y);
  return [...cells, ...imagesHere(cells).filter(([ix, iy]) => rows[iy]?.[ix] === was)];
}

/** Paint with the colour seen there. One of a variant's own paints its decals alone. */
export function pickAt(x: number, y: number) {
  const ch = rowsShown()[y]?.[x];
  if (!ch) return;
  takeInk(ch);
  if (ch !== TRANSPARENT && !(ch in activeNode().palette)) drawDecals(true);
}

/**
 * Arm a tool. Select and Move share the selection: a box drawn with one is carried
 * with the other. Any other tool lets go of it, baking a floating paste: a marquee
 * left behind under the pencil is state nobody is looking at, and the arrows and ⌫
 * would still answer to it. The other half is in `setSelection`: what selects arms
 * one of the two.
 *
 * Inert during a mode: a turn owns the selection it is turning, and the
 * perspective brush owns every click on the canvas.
 */
export function setTool(tool: Tool) {
  if (turning.on || perspective.on) return;
  if (!SELECTING.includes(tool)) clearSelection();
  editor.tool = tool;
}

/** What else there is to do with a tool, on this sprite. */
export const toolMore = ({ id, more = [] }: ToolEntry): More[] =>
  SELECTING.includes(id) && onSlices()
    ? [
        goesThrough()
          ? [id === "select" ? "M" : "⇧M", `this ${sliceWord()} only`]
          : ["⇧M", "selects through"],
        ...more,
      ]
    : more;

const onlyHere = () => `selecting on this ${sliceWord()} only`;

/** Select on this slice alone. */
export function selectHere() {
  const was = editor.through && onSlices();
  setTool("select");
  if (!was || editor.tool !== "select") return;
  setThrough(false);
  editor.status = onlyHere();
  editor.statusBad = false;
}

/** Select through every slice, or this slice alone. With a tool in hand that does not
 *  select, Select is taken up, going through. */
export function toggleThrough() {
  if (turning.on || perspective.on) return;
  const why = noThrough();
  if (!why) {
    const on = !goesThrough();
    takeUpSelect();
    setThrough(on);
    const n = depthOf(editor.sprite);
    editor.status = on ? `selecting on all ${n} ${sliceWord()}s` : onlyHere();
  } else editor.status = why;
  editor.statusBad = !!why;
}
