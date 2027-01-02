import {
  addSlice,
  moveSlice,
  opposite,
  removeSlice,
  renameSlice,
  type Side,
  sliceMoved,
} from "dab-core";

import { selectNode } from "./document.svelte";
import type { Goes } from "./marks.svelte";
import { editLayers, layerCount, layerPath, turnTo } from "./slices.svelte";
import { editor } from "./state.svelte";

// Layers: the slices of the file, its own grid the first of them, as the side panel lists them. They
// are the same ones, in the same order, from whichever side the sprite is looked at.

/** What is before a layer and what is past it, by the side the file has them from. */
export const ASIDE: Record<Side, readonly [string, string]> = {
  front: ["in front", "behind"],
  back: ["behind", "in front"],
  top: ["above", "below"],
  bottom: ["below", "above"],
  right: ["to the right", "to the left"],
  left: ["to the left", "to the right"],
};

/** What is at either end of the file's layers: its front and its back, or its top and its bottom. */
export const layerEnds = (): readonly [Side, Side] => [editor.cut.side, opposite(editor.cut.side)];

/** Draw on layer `n`, from the side looked at or, where that goes across the layers, the file's. */
export function pickLayer(n: number) {
  if (!layerPath(n)) turnTo(editor.cut.side);
  selectNode(layerPath(n) ?? []);
}

/** Where the layers go as one is put in at `n`, and as it is taken out. */
const pushed = (n: number): Goes => ({
  go: (at) => (at >= n ? at + 1 : at),
  back: (at) => (at > n ? at - 1 : at),
});

/** A layer right behind layer `after`, or before the front one with -1, and drawn on next: a copy of
 *  that one, or `blank`. */
export function addLayer(after = layerCount() - 1, blank = false) {
  const added = editLayers((s) => addSlice(s, after, blank), pushed(after + 1));
  if (!added) return;
  pickLayer(after + 1);
  // Put in before the front one, that one is layer 1 now.
  editor.status = `added layer ${after + 1}, ${blank ? "empty" : `a copy of layer ${after < 0 ? 1 : after}`}`;
}

/** Layer `from` put where `to` is, with its parts. */
export const moveLayer = (from: number, to: number) =>
  void editLayers((s) => moveSlice(s, from, to), {
    go: (n) => sliceMoved(n, from, to),
    back: (n) => sliceMoved(n, to, from),
  });

/** Layer `n` taken out; drawn on, the one that takes its place is drawn on next. */
export function removeLayer(n: number) {
  const last = layerCount() - 1;
  const { go, back } = pushed(n);
  editLayers((s) => removeSlice(s, n), {
    go: (at) => Math.min(back(at), last - 1),
    back: go,
  });
}

/** Layer `n` called `to`; an empty name takes it off. */
export const renameLayer = (n: number, to: string) => void editLayers((s) => renameSlice(s, n, to));
