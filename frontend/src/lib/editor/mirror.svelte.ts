import {
  mirrorSide,
  opposite,
  type Side,
  sidesOf,
  sliceOf,
  type SpriteBody,
  withNode,
} from "dab-core";

import { commit } from "./history.svelte";
import { dropFloat, hasSelection, isSelected, takes } from "./selection.svelte";
import { editor } from "./state.svelte";
import { activeNode, blocked, frameNow, goesThrough, onSlices } from "./tree.svelte";

// One half drawn over the other. A slice in hand is a layer of the sprite, so it is the sprite
// that is mirrored, every slice of it; a part or a level is mirrored by itself.

const pathOf = () => (sliceOf(editor.path) === null ? editor.path : []);
const nodeOf = (): SpriteBody => (pathOf().length ? activeNode() : editor.sprite);

/** The sides there are two of here. */
export const mirrorSides = (): Side[] => sidesOf(nodeOf());

/** What mirroring from `side` would do; `picked`, only the cells selected. */
export function mirrored(side: Side, picked = false) {
  const [slice, frame] = [sliceOf(editor.path) ?? 0, frameNow()];
  const grids = [editor.sprite, ...(editor.sprite.slices ?? [])];
  const only = (x: number, y: number, n: number, f: number) =>
    (n === slice || goesThrough()) &&
    f === frame &&
    isSelected(x, y) &&
    (!onSlices() || takes(grids[n].frames[f], x, y));
  return mirrorSide(nodeOf(), side, picked && hasSelection() ? { only } : {});
}

export function mirrorFrom(side: Side, picked = false) {
  if (blocked()) return;
  dropFloat();
  const { body, changed } = mirrored(side, picked);
  if (!changed) return;
  commit(withNode(editor.sprite, pathOf(), () => body));
  editor.status = `the ${opposite(side)} is the ${side}'s mirror image now: ${changed} cells`;
}
