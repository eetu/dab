import {
  addSlice as addSliceTo,
  isAbout,
  isPartRef,
  opposite,
  removeSlice as removeSliceFrom,
  renameSlice as renameSliceIn,
  type Side,
  sideOfWay,
  sliceOf,
  slicePath,
  type SpriteBody,
  type SpriteFile,
  stackSlices as stackSlicesIn,
  TRANSPARENT,
  wayFrom,
} from "dab-core";

import { commit, settle } from "./history.svelte";
import { turnMarks } from "./marks.svelte";
import { type Seen, seenAsFiled, seenFrom } from "./seen";
import { clearSelection } from "./selection.svelte";
import { editor } from "./state.svelte";
import { goesThrough, partAt, unturnable } from "./tree.svelte";

// Slices: the sprite in depth — core's format.ts says what one is. A new one is a copy of the
// one in front of it, drawn over from there; a slice is reached like a node, `["#1"]`, so every
// tool works on it unchanged.

/** A slice right behind slice `after` (0 the front, the sprite's own grid), a copy of it,
 *  and drawn on next. */
export function addSlice(after = editor.sprite.slices?.length ?? 0) {
  commit(addSliceTo(editor.sprite, after));
  editor.path = slicePath(after + 1);
  editor.status = `slice #${after + 1}, a copy of the slice before`;
}

/** Slice `n` called `to`; an empty name takes it off and it is `#n` again. */
export function renameSlice(n: number, to: string) {
  if (turnedAway("a name")) return;
  const next = renameSliceIn(editor.sprite, n, to);
  if (next === editor.sprite) return;
  commit(next);
}

/** Which way deeper is, by the side looked at. */
export const DEEPER: Record<Side, string> = {
  front: "behind",
  back: "behind",
  top: "below",
  bottom: "above",
  right: "beside",
  left: "beside",
};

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
  goesThrough() ? "every slice shows while you select through them" : null;

const now = (): Seen => ({ sprite: editor.sprite, side: editor.side, cut: editor.cut });

/** The sprite as its file has it, whichever side is looked at: what is saved, and nothing else. */
export const asFiled = (): SpriteFile => seenFrom(now(), editor.cut.side).sprite;

/** The sprite the right way round, for what is measured in the thing's own left, top and front. */
export const upright = (): SpriteFile =>
  isAbout(editor.side) ? seenFrom(now(), opposite(editor.side)).sprite : editor.sprite;

/** Another copy of what is open, as a file has it, in one step undo can take back. */
export function commitFiled(sprite: SpriteFile) {
  const filed = seenAsFiled(sprite);
  const seen = unturnable(sprite) ? filed : seenFrom(filed, editor.side);
  if (seen.side !== editor.side) forgetSlices();
  commit(seen.sprite);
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
  if (why) return refuse(`cannot slice the file from another side: ${why}`);
  const had = asFiled().slices?.some((l) => l.name);
  const slices = editor.sprite.slices?.map(({ name: _, ...rest }) => rest);
  commit({ ...editor.sprite, ...(slices && { slices }) });
  editor.cut = { side, names: [] };
  editor.status = `the file has its slices from the ${side} now${had ? ", without their names" : ""}`;
}

/** Whether what lies on the file's own grid cannot be added now, since another side is looked at. */
export function turnedAway(what: string): boolean {
  if (editor.side === editor.cut.side) return false;
  refuse(`turn to the ${editor.cut.side} to add ${what}: the file has its slices from there`);
  return true;
}

/** Slice `n` taken out; drawing on it, the front is drawn on next. */
export function removeSlice(n: number) {
  const next = removeSliceFrom(editor.sprite, n);
  if (next === editor.sprite) return;
  commit(next);
  if (sliceOf(editor.path) !== null) editor.path = [];
  // Flat again, it has the one side.
  if (!inDepth()) Object.assign(editor, seenAsFiled(seenFrom(now(), "front").sprite));
  settle();
}
