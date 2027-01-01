import {
  type Halves,
  halvesOf,
  imageOf,
  imagesOver,
  mirrorCells,
  type MirrorImage,
  nodeAt,
  rowsIn,
  sliceOf,
  slicePath,
  type Spot,
  type SpriteBody,
  type SpriteFile,
  unlike,
  withNode,
} from "dab-core";

import { dropFloat } from "./selection.svelte";
import { editor } from "./state.svelte";
import { activeNode, decalsNow, drawnOn, frameNow, pathKey, putOn } from "./tree.svelte";

// The mirror: while it is on, what is drawn on one half of the thing goes on the other too. Only
// what is drawn, so what differs between the halves already, such as lettering, stays. Which
// halves is the editor's to know; the file has both as they are drawn.

/** The node a mirror is of: the sprite with all its slices, or a part or level by itself. */
export const mirrorPath = (): string[] => (sliceOf(editor.path) === null ? [...editor.path] : []);
export const mirrorNode = (): SpriteBody =>
  mirrorPath().length ? activeNode() : (editor.sprite as SpriteBody);

const setting = () => editor.mirrors[pathKey(mirrorPath())];

/** The halves mirrored in what is in hand; none with the mirror off. */
export const halvesNow = (): Halves[] => {
  const set = setting();
  return set?.on ? halvesOf(mirrorNode()).filter((h) => set.over.includes(h)) : [];
};

/** The cells of each two halves that are not alike in this frame of what the tools draw on. */
export const unlikeNow = (halves: Halves): Spot[] =>
  unlike(drawnOn(mirrorNode()), halves, frameNow());

/** The two halves that are most alike already: a car's flanks, before its nose and its tail. */
function mostAlike(): Halves | undefined {
  const node = mirrorNode();
  const all = halvesOf(node).map((h) => ({ h, n: unlike(node, h, frameNow()).length }));
  return all.sort((a, b) => a.n - b.n)[0]?.h;
}

/** The mirror on, over the halves it was over last or else the two most alike; or off. */
export function toggleMirror() {
  const set = setting();
  const on = !halvesNow().length;
  const has = set?.over.filter((h) => halvesOf(mirrorNode()).includes(h)) ?? [];
  const first = has.length || !on ? undefined : mostAlike();
  if (on && !has.length && !first) return;
  dropFloat();
  editor.mirrors[pathKey(mirrorPath())] = { on, over: first ? [first] : has };
}

/** Mirror two halves too, or no more; without any left the mirror is off. */
export function toggleHalves(halves: Halves) {
  dropFloat();
  const now = halvesNow();
  const over = now.includes(halves) ? now.filter((h) => h !== halves) : [...now, halves];
  editor.mirrors[pathKey(mirrorPath())] = over.length
    ? { on: true, over }
    : { on: false, over: now };
}

/** The mirror images there are of a cell now. */
export const imagesNow = (): MirrorImage[] => imagesOver(mirrorNode(), halvesNow());

/** The node with a cell's image, and where on it that is. */
export function imageAt(image: MirrorImage, path: string[], x: number, y: number) {
  const at = imageOf(mirrorNode(), image, { slice: sliceOf(path) ?? 0, x, y });
  const whole = !mirrorPath().length;
  return { path: whole ? pathOfSlice(at.slice) : path, x: at.x, y: at.y };
}

const pathOfSlice = (n: number) => (n ? slicePath(n) : []);

/** Where on the grid in hand the images of its cells are, to show before anything is drawn. */
export const imagesHere = (cells: Iterable<readonly [number, number]>): [number, number][] => {
  const images = imagesNow().filter(({ slice }) => !slice);
  if (!images.length) return [];
  return [...cells].flatMap(([x, y]) =>
    images.map((image): [number, number] => {
      const at = imageAt(image, editor.path, x, y);
      return [at.x, at.y];
    }),
  );
};

/** The slices that what is drawn on the one in hand goes on too, where they are others. */
export const slicesBeside = (): number[] => {
  if (mirrorPath().length) return [];
  const n = sliceOf(editor.path) ?? 0;
  const at = imagesNow().map((image) => imageOf(mirrorNode(), image, { slice: n, x: 0, y: 0 }));
  return [...new Set(at.map(({ slice }) => slice))].filter((slice) => slice !== n);
};

/**
 * `next` with what those cells of the node in hand have now on their mirror images too. `onto`
 * says no to an image by what shows there. A hidden slice stays as it is.
 */
export function onBothHalves(
  next: SpriteFile,
  cells: Iterable<readonly [number, number]>,
  onto: (ch: string) => boolean = () => true,
): SpriteFile {
  const over = halvesNow();
  const path = mirrorPath();
  const node = nodeAt(next, path);
  if (!over.length || !node) return next;
  const slice = sliceOf(editor.path) ?? 0;
  const variant = decalsNow();
  const shows = (at: Spot, ch: string) => {
    if (variant === null) return ch;
    const grid = at.slice ? node.slices?.[at.slice - 1] : node;
    return (grid && rowsIn(grid, frameNow(), variant)[at.y]?.[at.x]) ?? ch;
  };
  const { body, changed } = mirrorCells(
    drawnOn(node),
    over,
    frameNow(),
    [...cells].map(([x, y]) => ({ slice, x, y })),
    (at, ch) =>
      onto(shows(at, ch)) && (!!path.length || !editor.hidden[pathKey(pathOfSlice(at.slice))]),
  );
  return changed.length ? withNode(next, path, (n) => putOn(n, body)) : next;
}
