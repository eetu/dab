import {
  HALVES,
  imageOf,
  imagesOver,
  mirrorSide,
  opposite,
  type Side,
  sideSeen,
  sidesOf,
  sliceOf,
  slicePath,
  type Spot,
  withNode,
} from "dab-core";

import { mirrorNode, mirrorPath } from "./halves";
import { commit } from "./history.svelte";
import { dropFloat, hasSelection, isSelected, takes } from "./selection.svelte";
import { editor } from "./state.svelte";
import { blocked, drawnOn, frameNow, goesThrough, gridAt, onSlices, putOn } from "./tree.svelte";

// One half drawn over the other. A slice in hand is a layer of the sprite, so it is the sprite
// that is mirrored, every slice of it; a part or a level is mirrored by itself.

/** The sides there are two of here. */
export const mirrorSides = (): Side[] =>
  sidesOf(mirrorNode()).map((side) => sideSeen(side, editor.side));

/** What mirroring from `side` would do; `picked`, only the cells selected, on whichever half. */
export function mirrored(side: Side, picked = false) {
  const [slice, frame] = [sliceOf(editor.path) ?? 0, frameNow()];
  const grids = [[], ...(editor.sprite.slices ?? []).map((_, i) => slicePath(i + 1))];
  const node = drawnOn(mirrorNode());
  const [image] = imagesOver(
    node,
    HALVES.filter((halves) => halves.split("-").includes(side)),
  );
  const isPicked = ({ slice: n, x, y }: Spot) =>
    (n === slice || goesThrough()) &&
    isSelected(x, y) &&
    (!onSlices() || takes(gridAt(grids[n]).rows, x, y));
  const only = (x: number, y: number, n: number, f: number) =>
    f === frame &&
    (isPicked({ slice: n, x, y }) || isPicked(imageOf(node, image, { slice: n, x, y })));
  return mirrorSide(node, sideSeen(side, editor.side), picked && hasSelection() ? { only } : {});
}

export function mirrorFrom(side: Side, picked = false) {
  if (blocked()) return;
  dropFloat();
  const { body, changed } = mirrored(side, picked);
  if (!changed) return;
  commit(withNode(editor.sprite, mirrorPath(), (n) => putOn(n, body)));
  editor.status = `the ${opposite(side)} is the ${side}'s mirror image now: ${changed} cells`;
}
