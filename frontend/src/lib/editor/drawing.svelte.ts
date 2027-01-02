import {
  brushPoints,
  depthOf,
  ellipsePoints,
  floodPoints,
  linePoints,
  rectPoints,
  samePoints,
  setPixels,
  type SpriteFile,
  squareTo,
  straightTo,
  TRANSPARENT,
  withoutCorners,
} from "dab-core";

import { drawDecals, isUnderDecal, rowsShown, strange } from "./decals.svelte";
import { imagesHere, onBothHalves } from "./halves";
import { commit } from "./history.svelte";
import { inkNow, takeInk } from "./inks";
import { perspective } from "./perspective.svelte";
import { clearSelection, dropFloat, setThrough, takeUpSelect } from "./selection.svelte";
import {
  type Brush,
  editor,
  type More,
  SELECTING,
  type Tool,
  type ToolEntry,
  WIDEST,
} from "./state.svelte";
import {
  activeNode,
  blocked,
  bodyPath,
  decalsNow,
  frameNow,
  goesThrough,
  noThrough,
  onSlices,
  pathKey,
  rowsNow,
  sliceWord,
  withFrame,
} from "./tree.svelte";
import { turning } from "./turn.svelte";

/** What a tool paints with — the eraser is a pencil loaded with transparent. */
const inkFor = (tool: Tool): string => (tool === "eraser" ? TRANSPARENT : inkNow());

type Cell = { x: number; y: number };

const sized = (tool: Tool): tool is keyof Brush => tool in editor.brush;
/** How many cells across a tool draws: one, for a tool that has no size. */
export const brushSize = (tool: Tool = editor.tool): number =>
  sized(tool) ? editor.brush[tool] : 1;

export function setBrush(tool: Tool, size: number) {
  if (sized(tool)) editor.brush[tool] = Math.max(1, Math.min(WIDEST, Math.round(size)));
}

/** The brush of the tool in hand, a cell wider or narrower. */
export function stepBrush(by: number) {
  const { tool } = editor;
  if (sized(tool)) setBrush(tool, editor.brush[tool] + by);
  editor.status = sized(tool)
    ? `${tool} ${editor.brush[tool]} px wide`
    : "the pencil, the eraser and the line have a brush size";
  editor.statusBad = false;
}

/** The pixels a drag would paint, for the live preview and for the commit. `even`: a square, a circle or
 *  a line at 45°. */
export function strokePoints(tool: Tool, from: Cell, to: Cell, even: boolean): [number, number][] {
  const filled = !!editor.other[tool];
  if (tool === "rect" || tool === "ellipse") {
    const end = even ? squareTo(from, to) : to;
    const points = tool === "rect" ? rectPoints : ellipsePoints;
    return points(from.x, from.y, end.x, end.y, filled);
  }
  const end = even && tool === "line" ? straightTo(from, to) : to;
  return brushPoints(linePoints(from.x, from.y, end.x, end.y), brushSize(tool));
}

/** Where the last line drawn by hand ended, and on what: a cell there is the same one on any slice. */
let last: (Cell & { of: string }) | null = $state.raw(null);
const drawnHere = () => `${editor.opened} ${editor.side} ${pathKey(bodyPath())}`;
const endAt = ({ x, y }: Cell) => (last = { x, y, of: drawnHere() });
/** The end of the last line, for the next to go on from, if it is on what is drawn now. */
export const lastEnd = (): Cell | null => (last?.of === drawnHere() ? last : null);

/** The freehand line being drawn: the sprite before it, and each cell it has gone through. */
let stroke: { before: SpriteFile; cells: [number, number][] } | null = null;

/** Begin a freehand line at a cell, or `joined`, at the end of the last one and straight to the cell. */
export function beginStroke(at: Cell, joined: boolean) {
  const from = (joined && lastEnd()) || at;
  stroke = { before: editor.sprite, cells: linePoints(from.x, from.y, at.x, at.y) };
  paint(brushPoints(stroke.cells, brushSize()), true);
  endAt(at);
}

/** Go on to a cell. A fast drag skips cells, so it is joined to the last. */
export function strokeTo(at: Cell) {
  if (!stroke) return;
  const [x, y] = stroke.cells.at(-1)!;
  const on = linePoints(x, y, at.x, at.y).slice(1);
  stroke.cells.push(...on);
  endAt(at);
  if (!editor.pixelPerfect || brushSize() > 1) return paint(brushPoints(on, brushSize()), false);
  // A corner is one only once the line has gone on from it, so the whole line is drawn again.
  editor.sprite = stroke.before;
  paint(withoutCorners(stroke.cells), false);
}

/** Put down a shape dragged out. */
export function drawShape(from: Cell, to: Cell, even: boolean) {
  paint(strokePoints(editor.tool, from, to, even), true);
  if (editor.tool === "line") endAt(even ? straightTo(from, to) : to);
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

/** What a fill takes: what is connected and of one colour, or all that is of it. */
const filled = (rows: string[], x: number, y: number) =>
  (editor.other.fill ? samePoints : floodPoints)(rows, x, y);

export function fillAt(x: number, y: number) {
  const rows = filling();
  const was = rows[y]?.[x];
  paint(filled(rows, x, y), true, (ch) => ch === was);
}

/** What a fill there would colour, its mirror images too: nothing where that changes nothing. */
export function fillPreview(x: number, y: number): [number, number][] {
  const rows = filling();
  const was = rows[y]?.[x];
  if (was === undefined || was === inkNow()) return [];
  const cells = filled(rows, x, y);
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
 * `other` is the way it works, as its key with ⇧ or without says; left out, it stays as it was.
 *
 * Inert during a mode: a turn owns the selection it is turning, and the
 * perspective brush owns every click on the canvas.
 */
export function setTool(tool: Tool, other = !!editor.other[tool]) {
  if (turning.on || perspective.on) return;
  if (!SELECTING.includes(tool)) clearSelection();
  editor.tool = tool;
  editor.other[tool] = other;
}

/** A tool as it is set: what it is called, its key, what it does. */
export function toolNow(t: ToolEntry): { label: string; key: string; hint: string } {
  const key = t.key.toUpperCase();
  if (t.id === "select" && editor.through && onSlices())
    return { label: "Select through", key: `⇧${key}`, hint: `${t.hint}, on every ${sliceWord()}` };
  if (t.other && editor.other[t.id])
    return { label: t.other.label, key: `⇧${key}`, hint: t.other.hint };
  return { label: t.label, key, hint: t.hint };
}

/** What else there is to do with a tool, on this sprite. */
export function toolMore({ id, key, more = [], other }: ToolEntry): More[] {
  const K = key.toUpperCase();
  if (other) return [editor.other[id] ? [K, other.words[0]] : [`⇧${K}`, other.words[1]], ...more];
  if (!SELECTING.includes(id) || !onSlices()) return more;
  const through: More = goesThrough()
    ? [id === "select" ? "M" : "⇧M", `this ${sliceWord()} only`]
    : ["⇧M", "selects through"];
  return [through, ...more];
}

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
