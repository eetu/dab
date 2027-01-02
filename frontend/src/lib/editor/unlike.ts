import { imageOf, imagesOver, sliceOf, slicePath, type Spot } from "dab-core";

import { selectNode } from "./document.svelte";
import { halvesNow, mirrorNode, mirrorPath, unlikeNow } from "./halves";
import { cellsNow, dropFloat, setSelection } from "./selection.svelte";
import { editor } from "./state.svelte";
import { sliceWord } from "./tree.svelte";

/**
 * Select the cells here that are not alike on both halves, or, if they are what is selected, those
 * of the next slice that has any: a slice and then its image, so each is seen as both have it.
 */
export function pickUnlike() {
  const node = mirrorNode();
  const by = new Map<number, [number, number][]>();
  const add = ({ slice, x, y }: Spot) => {
    if (!by.has(slice)) by.set(slice, []);
    by.get(slice)!.push([x, y]);
  };
  const beside = new Map<number, number>();
  for (const halves of halvesNow()) {
    const [image] = imagesOver(node, [halves]);
    for (const at of unlikeNow(halves)) {
      const other = imageOf(node, image, at);
      add(at);
      add(other);
      if (image.slice) beside.set(at.slice, other.slice).set(other.slice, at.slice);
    }
  }
  if (!by.size) return;
  const slices = [...by.keys()];
  const now = sliceOf(editor.path) ?? 0;
  const here = new Set((by.get(now) ?? []).map(String));
  const seen =
    here.size && cellsNow().length === here.size && cellsNow().every((c) => here.has(String(c)));
  const to = here.size && !seen ? now : slices[(slices.indexOf(now) + 1) % slices.length];
  if (!mirrorPath().length && to !== now) selectNode(to ? slicePath(to) : []);
  dropFloat();
  setSelection(by.get(to)!);
  const other = beside.get(to);
  const n = new Set(by.get(to)!.map(String)).size;
  const cells = n === 1 ? "1 cell" : `${n} cells`;
  editor.status =
    other === undefined
      ? `${cells} ${n === 1 ? "differs" : "differ"} between the halves`
      : `${cells} ${n === 1 ? "differs" : "differ"} between ${sliceWord()} ${to} and ${sliceWord()} ${other}`;
  editor.statusBad = false;
}
