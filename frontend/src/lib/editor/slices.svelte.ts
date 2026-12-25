import {
  addSlice as addSliceTo,
  recutSlices as recutSlicesIn,
  removeSlice as removeSliceFrom,
  renameSlice as renameSliceIn,
  sliceOf,
  slicePath,
  stackSlices as stackSlicesIn,
  TRANSPARENT,
  uncuttable,
  type Way,
  wayOf,
  WAYS,
} from "dab-core";

import { commit, settle } from "./history.svelte";
import { turnMarks } from "./marks.svelte";
import { clearSelection } from "./selection.svelte";
import { editor } from "./state.svelte";
import { goesThrough } from "./tree.svelte";

// Slices: the sprite in depth — core's format.ts says what one is. A new one is a copy of the
// one in front of it, drawn over from there; a slice is reached like a node, `["#1"]`, so every
// tool works on it unchanged.

/** A slice right behind slice `after` (0 the front, the sprite's own grid), a copy of it,
 *  and drawn on next. */
export function addSlice(after = editor.sprite.slices?.length ?? 0) {
  commit(addSliceTo(editor.sprite, after));
  editor.path = slicePath(after + 1);
  editor.status = `slice #${after + 1}, a copy of the one before it`;
}

/** Slice `n` called `to`; an empty name takes it off and it is `#n` again. */
export function renameSlice(n: number, to: string) {
  const next = renameSliceIn(editor.sprite, n, to);
  if (next === editor.sprite) return;
  commit(next);
}

/** What the grid is to look at, and where the next slice goes, by the way the slices go. */
export const FACES: Record<Way, { side: string; next: string }> = {
  back: { side: "front", next: "behind" },
  down: { side: "top", next: "below" },
  left: { side: "side", next: "beside" },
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

/** Its slices going `way` from its grid, as they are drawn. */
export function stackSlices(way: Way) {
  const next = stackSlicesIn(editor.sprite, way);
  if (next === editor.sprite) return;
  commit(next, turnMarks(way));
  editor.status = `this grid is the ${FACES[way].side} now`;
}

/** The same voxels cut to go `way`; without one, the next side round. Drawn on next is the first
 *  slice with anything in it, since the box round a thing is often empty at its edge. */
export function recutSlices(way = WAYS[(WAYS.indexOf(wayOf(editor.sprite)) + 1) % WAYS.length]) {
  const why = uncuttable(editor.sprite);
  if (why) {
    editor.status = `cannot be drawn from another side: ${why}`;
    editor.statusBad = true;
    return;
  }
  const next = recutSlicesIn(editor.sprite, way);
  if (next === editor.sprite) return;
  const named = editor.sprite.slices?.some((l) => l.name);
  clearSelection();
  commit(next);
  const drawn = [next, ...(next.slices ?? [])].findIndex(({ frames }) =>
    frames.some((rows) => rows.some((row) => [...row].some((ch) => ch !== TRANSPARENT))),
  );
  editor.path = drawn > 0 ? slicePath(drawn) : [];
  settle();
  if (named) editor.status = "the slices are other ones now, so their names are gone";
}

/** Slice `n` taken out; drawing on it, the front is drawn on next. */
export function removeSlice(n: number) {
  const next = removeSliceFrom(editor.sprite, n);
  if (next === editor.sprite) return;
  commit(next);
  if (sliceOf(editor.path) !== null) editor.path = [];
  settle();
}
