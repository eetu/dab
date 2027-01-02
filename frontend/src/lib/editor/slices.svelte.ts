import {
  cutOf,
  depthOf,
  gridOf,
  isAbout,
  isPartRef,
  type Line,
  opposite,
  type Side,
  sideOfWay,
  sliceFrom,
  sliceOf,
  slicePath,
  spotFrom,
  type SpriteBody,
  type SpriteFile,
  stackSlices as stackSlicesIn,
  TRANSPARENT,
  wayFrom,
  wayOf,
} from "dab-core";

import { type Along, commit, settle } from "./history.svelte";
import { type Goes, layerMarks, turnMarks } from "./marks.svelte";
import { type Seen, seenAsFiled, seenFrom } from "./seen";
import { clearSelection } from "./selection.svelte";
import { editor } from "./state.svelte";
import { goesThrough, partAt, sliceWord, unturnable } from "./tree.svelte";

// Slices: the sprite in depth — core's format.ts says what one is. A slice is reached like a node,
// `["#1"]`, so every tool works on it unchanged. What a person is told of is the file's own slices,
// called its layers, the same ones from whichever side it is looked at (`layers.svelte.ts`); what
// another side has in hand is a section, which goes across them (`sliceWord`).

/** Whether the open sprite is a thing in depth, to be drawn from more than one side. */
export const inDepth = (): boolean => !!(editor.sprite.slices?.length || editor.sprite.stack);

/** The slice in hand, 0 the front; null with a part or a level in hand. */
export const sliceNow = (): number | null => (editor.path.length ? sliceOf(editor.path) : 0);

/** The slices before and after the one in hand, as this frame of them is drawn. */
export function neighbourSlices(): { before?: string[]; after?: string[] } {
  const n = sliceNow();
  if (n === null) return {};
  const all = [editor.sprite, ...(editor.sprite.slices ?? [])];
  return { before: all[n - 1]?.frames[editor.frame], after: all[n + 1]?.frames[editor.frame] };
}

/** Why the slices either side do not show by themselves now, or null. */
export const noNeighbours = (): string | null =>
  goesThrough() ? `every ${sliceWord()} shows while you select through them` : null;

const now = (): Seen => ({ sprite: editor.sprite, side: editor.side, cut: editor.cut });

/** The sprite as its file has it, whichever side is looked at: what is saved, and nothing else. */
export const asFiled = (): SpriteFile => seenFrom(now(), editor.cut.side).sprite;

/** The sprite the right way round, for what is measured in the thing's own left, top and front. */
export const upright = (): SpriteFile =>
  isAbout(editor.side) ? seenFrom(now(), opposite(editor.side)).sprite : editor.sprite;

/** How many layers the file has, the front one with them. */
export function layerCount(): number {
  const s = editor.sprite;
  return gridOf(wayFrom(editor.cut.side), cutOf(wayOf(s), s.w, s.h, depthOf(s))).deep;
}

/** Layer `n` of the file as the slice it is from the side looked at, and back; null from a side that
 *  goes across them. */
const layerSeen = (n: number): number | null =>
  wayFrom(editor.side) === wayFrom(editor.cut.side)
    ? sliceFrom(editor.sprite, editor.side, n)
    : null;

/** The file's layer that a row or a column of the grid looked at is on. */
export function layerOfLine(line: Line, at: number): number {
  const s = editor.sprite;
  const spot = { slice: 0, x: line === "column" ? at : 0, y: line === "row" ? at : 0 };
  const box = cutOf(wayOf(s), s.w, s.h, depthOf(s));
  return spotFrom(editor.side, editor.cut.side, box, spot).slice;
}

/** The file's layer in hand, 0 the front one; null with a part or a level in hand, or a section. */
export function layerNow(): number | null {
  const n = sliceNow();
  return n === null ? null : layerSeen(n);
}

/** The path of the file's layer `n` from the side looked at; null where that goes across them. */
export function layerPath(n: number): string[] | null {
  const at = layerSeen(n);
  return at === null ? null : at ? slicePath(at) : [];
}

/** The file's layers put through `fn`, whichever side is looked at; whether that changed them. Where
 *  they go by it is `goes`: the one in hand stays in hand, and the marks on what they are on. */
export function editLayers(fn: (sprite: SpriteFile) => SpriteFile, goes?: Goes): boolean {
  const was = asFiled();
  const next = fn(was);
  if (next === was) return false;
  clearSelection();
  const held = layerNow();
  commitFiled(next, goes && layerMarks(goes));
  forgetSlices();
  // With one layer it is flat, and has the one side.
  if (depthOf(next) === 1 && !next.stack) Object.assign(editor, seenAsFiled(next));
  if (held !== null) editor.path = layerPath(goes?.go(held) ?? held) ?? [];
  settle();
  return true;
}

/** Another copy of what is open, as a file has it, in one step undo can take back. */
export function commitFiled(sprite: SpriteFile, along?: Along) {
  const filed = seenAsFiled(sprite);
  const seen = unturnable(sprite) ? filed : seenFrom(filed, editor.side);
  if (seen.side !== editor.side) forgetSlices();
  commit(seen.sprite, along);
  editor.side = seen.side;
  editor.cut = seen.cut;
}

/** What is noted of slices by their number, which are other ones once it is turned. */
function forgetSlices() {
  for (const notes of [editor.hidden, editor.shown]) {
    for (const key of Object.keys(notes)) if (key.startsWith("#")) delete notes[key];
  }
}

/** The slice last drawn on from each side, of the document `opened`. */
let left: { opened: number; at: Partial<Record<Side, number>> } = { opened: -1, at: {} };

const refuse = (why: string) => {
  editor.status = why;
  editor.statusBad = true;
};

const isDrawn = ({ frames }: Pick<SpriteBody, "frames">) =>
  frames.some((rows) => rows.some((row) => [...row].some((ch) => ch !== TRANSPARENT)));

/** The side T goes to: the front, the top and the right in turn. */
export const nextSide = (): Side => {
  const all: Side[] = ["front", "top", "right"];
  const at = all.indexOf(isAbout(editor.side) ? opposite(editor.side) : editor.side);
  return all[(at + 1) % all.length];
};

/** Look at it from `side` and draw on it there: the same voxels, and no edit. A part in hand stays so;
 *  else in hand is the slice last drawn on from there, or the first with anything in it, since the box
 *  round a thing is often empty at its edge. */
export function turnTo(side: Side) {
  if (side === editor.side) return;
  const why = unturnable();
  if (why) return refuse(`cannot turn to another side: ${why}`);
  if (left.opened !== editor.opened) left = { opened: editor.opened, at: {} };
  left.at[editor.side] = sliceNow() ?? 0;
  clearSelection();
  forgetSlices();
  Object.assign(editor, seenFrom(now(), side));
  if (!partAt(editor.path)) {
    const all = [editor.sprite, ...(editor.sprite.slices ?? [])];
    const n = left.at[side] ?? Math.max(0, all.findIndex(isDrawn));
    editor.path = n > 0 && n < all.length ? slicePath(n) : [];
  }
  settle();
}

/** Why the thing cannot be turned with its grid left as drawn, or null. */
export const unstackable = (): string | null =>
  editor.sprite.parts?.some(isPartRef) ? "borrowed parts do not turn with it" : null;

/** The grid as drawn is `side` of the thing: the thing is turned, and what is drawn stays. */
export function stackSlices(side: Side) {
  if (side === editor.side) return;
  const why = unstackable();
  if (why) return refuse(`cannot turn the sprite: ${why}`);
  const { cut } = editor;
  const filed = cut.side === editor.side ? { ...cut, side: sideOfWay(wayFrom(side)) } : cut;
  commit(stackSlicesIn(editor.sprite, wayFrom(side)), turnMarks(side));
  editor.cut = filed;
  editor.status = `this grid is the ${side} now`;
}

/** The file cut from `side`: the same voxels, every row of it another. */
export function cutFileFrom(side: Side) {
  const { cut } = editor;
  if (side === cut.side) return;
  const why = unturnable();
  if (why) return refuse(`cannot cut the layers from another side: ${why}`);
  const { front, slices: was } = asFiled();
  const had = front || was?.some((l) => l.name);
  const slices = editor.sprite.slices?.map(({ name: _, ...rest }) => rest);
  commit({ ...editor.sprite, front: undefined, ...(slices && { slices }) });
  editor.cut = { side, names: [] };
  editor.status = `the file has its layers from the ${side} now${had ? ", without their names" : ""}`;
}

/** Whether what lies on the file's own grid cannot be added now, since another side is looked at. */
export function turnedAway(what: string): boolean {
  if (editor.side === editor.cut.side) return false;
  refuse(`turn to the ${editor.cut.side} to add ${what}: the file has its layers from there`);
  return true;
}
