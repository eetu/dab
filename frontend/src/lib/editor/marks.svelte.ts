import {
  cutOf,
  depthOf,
  levelOf,
  linePoints,
  type Side,
  sliceOf,
  type Spot,
  spotFrom,
  wayOf,
} from "dab-core";

import type { Along } from "./history.svelte";
import { cellsNow } from "./selection.svelte";
import { editor } from "./state.svelte";
import { nodeOrigin } from "./tree.svelte";

// Marks: spots, lines and outlines laid over the art to draw by. They are the editor's, never the
// file's, and one is a place in the thing rather than on a slice: it shows on every slice, and
// where it belongs once the thing is cut another way.

type Cell = { x: number; y: number };

export type Mark = {
  /** Its cells, on the slices as they are drawn from this side. */
  side: Side;
  cells: Spot[];
  /** A spot, with lines through it across the whole grid. */
  cross?: boolean;
  /** The level it was laid on, which has a grid of its own. */
  level?: string;
};

/** `cleared`: those last taken off, until another is laid. */
export const marks = $state({ list: [] as Mark[], shown: true, cleared: [] as Mark[] });

export function resetMarks(list: Mark[] = []) {
  marks.list = list;
  marks.cleared = [];
  marks.shown = true;
}

const here = () => levelOf(editor.path) ?? undefined;

function lay(cells: readonly (readonly [number, number])[], cross = false) {
  if (!cells.length) return;
  const slice = sliceOf(editor.path) ?? 0;
  marks.list.push({
    side: editor.side,
    cells: cells.map(([x, y]) => ({ slice, x, y })),
    ...(cross && { cross }),
    ...(here() && { level: here() }),
  });
  marks.shown = true;
  marks.cleared = [];
}

/** Lines across the grid through one cell. */
export const markSpot = ({ x, y }: Cell) => lay([[x, y]], true);

/** The cells the pencil would take from one to the other. */
export const markLine = (from: Cell, to: Cell) => lay(linePoints(from.x, from.y, to.x, to.y));

/** The outline of what is selected. */
export function markSelection() {
  const o = nodeOrigin(editor.path);
  lay(cellsNow().map(([x, y]) => [x + o.x, y + o.y] as const));
}

const covers = (cells: Cell[], x: number, y: number) => cells.some((c) => c.x === x && c.y === y);

/** A mark as it lies on the grid now on the stage. */
export type Laid = { mark: Mark; cells: Cell[]; cross: boolean };

const boxNow = () => {
  const s = editor.sprite;
  return cutOf(wayOf(s), s.w, s.h, depthOf(s));
};

/** The marks of what is on the stage, on its grid. */
export function marksHere(): Laid[] {
  const box = boxNow();
  const level = here();
  return marks.list
    .filter((m) => m.level === level)
    .map((mark) => {
      const cells: Cell[] = [];
      for (const c of mark.cells) {
        const { x, y } = level ? c : spotFrom(mark.side, editor.side, box, c);
        if (!covers(cells, x, y)) cells.push({ x, y });
      }
      return { mark, cells, cross: !!mark.cross };
    });
}

/** The mark drawn at a cell, the last one laid first. */
export const markAt = ({ x, y }: Cell): Mark | null =>
  marksHere()
    .reverse()
    .find((m) => covers(m.cells, x, y))?.mark ?? null;

/** Take off the marks drawn at these cells; `more` for the same drag going on. */
export function wipeMarks(at: Cell[], more = false) {
  if (!more) marks.cleared = [];
  const gone = marksHere()
    .filter((m) => at.some(({ x, y }) => covers(m.cells, x, y)))
    .map((m) => m.mark);
  if (!gone.length) return;
  marks.list = marks.list.filter((m) => !gone.includes(m));
  marks.cleared.push(...gone);
}

export function clearMarks() {
  marks.cleared = marks.list;
  marks.list = [];
}

/** Those last taken off, back among the rest. */
export function restoreMarks() {
  resetMarks([...marks.list, ...marks.cleared]);
}

const each = (fn: (m: Mark) => Mark) => {
  marks.list = marks.list.map(fn);
  marks.cleared = marks.cleared.map(fn);
};

/** The marks as cells of the slices drawn from `side`, `fn` having its way with each. */
const recut = (side: Side, fn: (c: Spot) => Spot, to = side) => {
  const box = boxNow();
  each((m) =>
    m.level ? m : { ...m, side: to, cells: m.cells.map((c) => fn(spotFrom(m.side, side, box, c))) },
  );
};

/** The marks beside an edit that moves the art on its grid, or `level`'s art on its own. */
export function shiftMarks(dx: number, dy: number, level: string | null): Along {
  const { side } = editor;
  const by = (x: number, y: number) => () => {
    const move = (c: Spot) => ({ ...c, x: c.x + x, y: c.y + y });
    if (level === null) return recut(side, move);
    each((m) => (m.level === level ? { ...m, cells: m.cells.map(move) } : m));
  };
  return { go: by(dx, dy), back: by(-dx, -dy) };
}

/** Beside an edit that says the slices as drawn are seen from `side`: that is where it is looked at
 *  from then, and the marks stay on their cells. */
export function turnMarks(side: Side): Along {
  const was = editor.side;
  const say = (from: Side, to: Side) => () => {
    recut(from, (c) => c, to);
    editor.side = to;
  };
  return { go: say(was, side), back: say(side, was) };
}
