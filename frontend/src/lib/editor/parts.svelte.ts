import {
  addLine,
  addPart as addPartTo,
  cloneSprite,
  cutAs,
  flattenSprite,
  type Flip,
  freePartName,
  halfTurn,
  isAbout,
  isPartRef,
  levelOf,
  liftPart,
  type Line,
  moveParts as movePartsIn,
  nodeAt,
  padSprite,
  type Part,
  recutSlices,
  removeLine,
  removeParts as removePartsFrom,
  sliceOf,
  type SpriteBody,
  type SpriteFile,
  wayOf,
  withNode,
} from "dab-core";

import { commit, settle } from "./history.svelte";
import { lineMarks, shiftMarks } from "./marks.svelte";
import { cellsNow, clearSelection, hasSelection, takes } from "./selection.svelte";
import { layerCount, layerOfLine, sliceNow } from "./slices.svelte";
import { editor } from "./state.svelte";
import {
  activeNode,
  activeRef,
  blocked,
  frameOf,
  holdSlice,
  isHidden,
  nodeOrigin,
  partAt,
  pathKey,
  resolvePart,
  rowsNow,
  stageSlice,
  unturnable,
} from "./tree.svelte";

// A part is a placement plus a body, and both live in the parent — so adding,
// moving and removing one is an edit to the node above it. That is what keeps a
// drag of a door a single ordinary snapshot of the whole sprite.

/** Rewrite a node's part list. */
const withParts = (path: readonly string[], fn: (parts: Part[]) => Part[]) =>
  commit(withNode(editor.sprite, path, (n) => ({ ...n, parts: fn(n.parts ?? []) })));

/** A level is the whole subject at another size, and has no parts of its
 *  own. Says so and is true when the tools are pointed at one. */
function onLevel(): boolean {
  if (levelOf(editor.path) === null) return false;
  editor.status = "a size has no parts — add them to the sprite";
  editor.statusBad = true;
  return true;
}

/** Where a new part goes: on the part in hand, or on the sprite at the slice in hand. Beside a part
 *  that is borrowed, which has none of its own. */
export function partHost(): { path: string[]; z: number } {
  if (activeRef()) {
    const path = editor.path.slice(0, -1);
    return { path, z: stageSlice() - nodeOrigin(path).z };
  }
  const n = sliceNow();
  return n === null ? { path: [...editor.path], z: 0 } : { path: [], z: n };
}

/**
 * Add a part there: a blank grid, or a reference to another sprite.
 *
 * Dropped at the node's top-left rather than centred — a part goes where its
 * subject is, and nudging from a corner is less work than finding where the
 * middle put it. A borrowed sprite stands the way it was drawn, whichever side
 * it is dropped from.
 */
export function addPart(spec: {
  use?: string;
  w?: number;
  h?: number;
  name?: string;
}): string | null {
  if (onLevel() || spec.use === editor.sprite.name) return null;
  const { path, z } = partHost();
  const node = nodeAt(editor.sprite, path);
  if (!node) return null;
  const flip = spec.use && isAbout(editor.side) ? halfTurn(wayOf(editor.sprite)) : undefined;
  const made = addPartTo(node, { ...spec, z, flip });
  commit(withNode(editor.sprite, path, () => made.node));
  return made.name;
}

/**
 * Lift the selection out into a part of its own.
 *
 * The way a subject actually becomes an assembly: a door is drawn into the body
 * first, because that is how you draw a car, and only then does it need to open.
 * A rough box around it beats redrawing it — the extra it catches is erased
 * inside the part afterwards, where the same pixels are still underneath.
 *
 * Copied rather than moved by default, for exactly that reason: trim a part that
 * was CUT out and the body has a rectangular hole where the trimmings were.
 * Clearing the source is the separate, deliberate step it should be.
 *
 * Every frame comes along, not just the one on screen. The selection is a region
 * of the drawing, and a body with three frames hands over a part with three.
 */
export function partFromSelection(name: string, lift = false): string | null {
  if (!hasSelection() || onLevel()) return null;
  const rows = rowsNow();
  const pts = cellsNow().filter(([x, y]) => takes(rows, x, y));
  const slice = sliceNow();
  const path = slice === null ? editor.path : [];
  const node = slice === null ? activeNode() : editor.sprite;
  const made = liftPart(node, name, pts, { cut: lift, slice: slice ?? 0 });
  if (!made) return null;
  commit(withNode(editor.sprite, path, () => made.node));
  clearSelection();
  return made.name;
}

/** A part's body, as a sprite that could stand on its own. */
export function spriteFromPart(path: readonly string[], name: string): SpriteFile | null {
  const part = partAt(path);
  if (!part || isPartRef(part)) return null;
  const { name: _n, x: _x, y: _y, z: _z, behind: _b, flip: _f, ...body } = part;
  // Its slices go the way the sprite's do, which a file of its own has to say.
  const way = wayOf(editor.sprite);
  return cloneSprite({ ...body, name, ...(body.slices && way !== "back" && { stack: way }) });
}

/**
 * Give a `use` part its own copy of the pixels it borrows.
 *
 * The way back out of sharing: the wheel stops following the folder's and
 * becomes this sprite's to bend, sliced the way the sprite is. Placement, `behind`
 * and `flip` stay.
 */
export function inlinePart(path: readonly string[]): boolean {
  const part = partAt(path);
  if (!part || !isPartRef(part)) return false;
  const source = resolvePart(part.use);
  if (!source) return false;
  const way = wayOf(editor.sprite);
  const cut = unturnable(source) ? cutAs(source, way) : recutSlices(source, way, resolvePart);
  const { stack: _s, levels: _l, ...body } = cloneSprite(cut);
  const key = path[path.length - 1];
  commit(
    withNode(editor.sprite, path.slice(0, -1), (n) => ({
      ...n,
      parts: (n.parts ?? []).map((p) =>
        p.name === key
          ? ({
              ...body,
              name: p.name,
              x: p.x,
              y: p.y,
              ...(p.z ? { z: p.z } : {}),
              ...(p.behind ? { behind: true } : {}),
              ...(p.flip ? { flip: p.flip } : {}),
            } as Part)
          : p,
      ),
    })),
  );
  return true;
}

/**
 * Point a part at a sprite in the folder instead of carrying its own pixels.
 *
 * What turns one wheel into two: detach it, and every further copy is a
 * reference to the same drawing rather than a second one to keep in step.
 */
export function usePartInstead(path: readonly string[], use: string) {
  if (!path.length || use === editor.sprite.name) return;
  const key = path[path.length - 1];
  commit(
    withNode(editor.sprite, path.slice(0, -1), (n) => ({
      ...n,
      parts: (n.parts ?? []).map((p) =>
        p.name === key
          ? ({
              name: p.name,
              x: p.x,
              y: p.y,
              ...(p.z ? { z: p.z } : {}),
              ...(p.behind ? { behind: true } : {}),
              ...(p.flip ? { flip: p.flip } : {}),
              use,
            } as Part)
          : p,
      ),
    })),
  );
  settle();
}

export function removePart(path: readonly string[]) {
  if (!path.length) return;
  const name = path[path.length - 1];
  withParts(path.slice(0, -1), (parts) => parts.filter((p) => p.name !== name));
  settle();
}

/**
 * Another one of these.
 *
 * A borrowed part is copied as a REFERENCE — which is the whole point of
 * borrowing, and the second wheel: both draw the one sprite, so fixing it once
 * fixes both. A part with its own pixels is copied as its own pixels, deeply,
 * because two independent drawings is what having your own pixels means.
 */
export function duplicatePart(path: readonly string[]) {
  if (!path.length) return;
  const part = partAt(path);
  if (!part) return;
  withParts(path.slice(0, -1), (parts) => {
    // Not cloneSprite for a reference: it has no frames to clone, and asking it
    // for some is how duplicating a borrowed part used to throw.
    const copy = (isPartRef(part) ? { ...part } : { ...cloneSprite(part as SpriteBody) }) as Part;
    copy.name = freePartName(parts, part.name);
    const i = parts.findIndex((p) => p.name === part.name);
    return [...parts.slice(0, i + 1), copy, ...parts.slice(i + 1)];
  });
}

/** Reorder among siblings — the list is the draw order. */
export function movePart(path: readonly string[], to: number) {
  if (!path.length) return;
  const name = path[path.length - 1];
  withParts(path.slice(0, -1), (parts) => {
    const from = parts.findIndex((p) => p.name === name);
    if (from < 0 || to < 0 || to >= parts.length || from === to) return parts;
    const next = [...parts];
    const [p] = next.splice(from, 1);
    next.splice(to, 0, p);
    return next;
  });
}

/**
 * The parts picked together — every one that still exists, or the selected
 * part alone. A set picked with its own children in it still moves each piece
 * once: core's `topmost` sees to that.
 */
export function pickedPaths(): string[][] {
  const paths = editor.picked.map((k) => k.split("/")).filter((p) => partAt(p));
  if (paths.length) return paths;
  return editor.path.length && partAt(editor.path) ? [[...editor.path]] : [];
}

/** Move the picked parts by a step, `dz` of it deeper. `fresh` starts a new undo entry, so a
 *  drag or a held arrow is one, the way a stroke is. */
export function moveParts(dx: number, dy: number, fresh = true, dz = 0) {
  const paths = pickedPaths();
  if (!paths.length || (!dx && !dy && !dz)) return;
  // It goes past the slice looked at, which stays.
  if (dz) holdSlice(stageSlice());
  const next = movePartsIn(editor.sprite, paths, dx, dy, dz);
  if (fresh) commit(next);
  else {
    editor.sprite = next;
    editor.dirty = true;
  }
}

/** Travel by the keys for the picked parts, `dz` of it deeper. A run of presses inside half a
 *  second rides one undo entry, the way a drag's pixels ride one snapshot —
 *  holding an arrow is one gesture, not forty. */
let nudging: ReturnType<typeof setTimeout> | null = null;
export function nudgePart(dx: number, dy: number, dz = 0) {
  if (!pickedPaths().length) return;
  const fresh = nudging === null;
  if (nudging) clearTimeout(nudging);
  nudging = setTimeout(() => (nudging = null), 500);
  moveParts(dx, dy, fresh, dz);
}

/** Take out every picked part — one undo entry, and nothing to confirm, since
 *  that undo is what puts them back. */
export function removePickedParts() {
  const paths = pickedPaths();
  if (!paths.length) return;
  commit(removePartsFrom(editor.sprite, paths));
  settle();
}

/** Change one part's placement — where it sits, which way round, which side of
 *  its parent it draws on. `fresh` starts a new undo step, so a whole drag folds
 *  into one the way a stroke does. */
export function placePart(path: readonly string[], next: Partial<Part>, fresh = true) {
  if (!path.length) return;
  if (next.z !== undefined && pathKey(path) === pathKey(editor.path)) holdSlice(stageSlice());
  const name = path[path.length - 1];
  const parent = path.slice(0, -1);
  const apply = (s: SpriteFile) =>
    withNode(s, parent, (n) => ({
      ...n,
      parts: (n.parts ?? []).map((p) => (p.name === name ? ({ ...p, ...next } as Part) : p)),
    }));
  if (fresh) commit(apply(editor.sprite));
  else {
    editor.sprite = apply(editor.sprite);
    editor.dirty = true;
  }
}

export function renamePart(path: readonly string[], to: string) {
  const name = to.trim();
  if (!path.length || !name) return;
  const was = path[path.length - 1];
  const parent = nodeAt(editor.sprite, path.slice(0, -1));
  if (!parent || name === was || parent.parts?.some((p) => p.name === name)) return;
  placePart(path, { name });
  // The path and every key held under it move with the name.
  const oldKey = pathKey(path);
  const newKey = pathKey([...path.slice(0, -1), name]);
  if (editor.shown[oldKey] !== undefined) {
    editor.shown[newKey] = editor.shown[oldKey];
    delete editor.shown[oldKey];
  }
  if (editor.hidden[oldKey]) {
    editor.hidden[newKey] = true;
    delete editor.hidden[oldKey];
  }
  editor.picked = editor.picked.map((k) => (k === oldKey ? newKey : k));
  if (pathKey(editor.path) === oldKey) editor.path = [...path.slice(0, -1), name];
}

export const setPartFlip = (path: readonly string[], flip: Flip | null) =>
  placePart(path, { flip: flip ?? undefined });
export const setPartBehind = (path: readonly string[], behind: boolean) =>
  placePart(path, { behind: behind || undefined });

/**
 * Grow a node by a margin and pull its placement back by the same, so nothing on
 * screen moves.
 *
 * The answer to a part that needs a pixel outside its canvas. Never automatic: a
 * resize crops or pads, and that belongs behind a press.
 */
export function padNode(path: readonly string[], l: number, t: number, r: number, b: number) {
  // Every slice is on the sprite's grid, so they grow together.
  if (sliceOf(path) !== null) path = [];
  const node = nodeAt(editor.sprite, path);
  if (!node || (!l && !t && !r && !b)) return;
  if (node.w + l + r < 1 || node.h + t + b < 1) return;
  let next = withNode(editor.sprite, path, (n) => padSprite(n, l, t, r, b));
  const part = partAt(path);
  if (part) {
    const name = path[path.length - 1];
    next = withNode(next, path.slice(0, -1), (n) => ({
      ...n,
      parts: (n.parts ?? []).map((p) => (p.name === name ? { ...p, x: p.x - l, y: p.y - t } : p)),
    }));
  }
  commit(next, part ? undefined : shiftMarks(l, t, levelOf(path)));
}

/** The node whose rows and columns are in hand: every slice's are the sprite's. */
const lined = () => (sliceOf(editor.path) === null ? editor.path : []);

/** The sprite as it would be with a row or a column put in, for the canvas to show before it is. */
export const withLineAt = (line: Line, at: number, like?: number) =>
  withNode(editor.sprite, lined(), (n) => addLine(n, line, at, like));

/** A row or a column put in before line `at` of the node in hand, empty or a copy of line `like`. */
export const addLineAt = (line: Line, at: number, like?: number) =>
  reline(line, at, true, (n) => addLine(n, line, at, like));

/** Row or column `at` of the node in hand taken out. */
export const removeLineAt = (line: Line, at: number) =>
  reline(line, at, false, (n) => removeLine(n, line, at));

function reline(line: Line, at: number, added: boolean, fn: (n: SpriteBody) => SpriteBody) {
  if (blocked()) return;
  clearSelection();
  const path = lined();
  const node = nodeAt(editor.sprite, path);
  if (!node || fn(node) === node) return;
  // Seen from another side, a line can be a layer of the file's, and takes its name with it.
  const { names } = editor.cut;
  const layer = added ? null : layerOfLine(line, at);
  commit(
    withNode(editor.sprite, path, fn),
    partAt(path) ? undefined : lineMarks(line, at, added, levelOf(path)),
  );
  if (path.length || editor.side === editor.cut.side || layerCount() === names.length) return;
  if (added) names.splice(layerOfLine(line, at), 0, undefined);
  else if (layer !== null) names.splice(layer, 1);
}

// ---------- flatten ----------

/**
 * The active node's assembly baked flat, exactly as the canvas shows it —
 * parts at their shown frames, hidden eyes honoured, glass blended. Variants
 * stay behind: they are skins over the base, and the bake is of the base.
 */
export function flattenedNode(name: string): { sprite: SpriteFile; added: number } | null {
  const node = activeNode();
  if (!node.parts?.length) return null;
  const flat = flattenSprite(node, {
    resolve: resolvePart,
    frameOf: (path, n, f) => frameOf([...editor.path, ...path], n, f),
    hidden: (path) => isHidden([...editor.path, ...path]),
  });
  return {
    sprite: { name, w: flat.w, h: flat.h, palette: flat.palette, frames: flat.frames },
    added: flat.added.length,
  };
}
