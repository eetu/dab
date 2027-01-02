import {
  allChars,
  blankSprite,
  depthOf,
  isPartRef,
  levelOf,
  nodeAt,
  slicePath,
  type SpriteFile,
  TRANSPARENT,
} from "dab-core";

import { closeMenu } from "../menu.svelte";
import { commit, resetHistory, settle } from "./history.svelte";
import { dropInks } from "./inks";
import { resetMarks } from "./marks.svelte";
import { endPerspective, perspective } from "./perspective.svelte";
import { seenAsFiled } from "./seen";
import { clearSelection, dropFloat, emptySelection, floating } from "./selection.svelte";
import { commitFiled } from "./slices.svelte";
import { editor } from "./state.svelte";
import {
  allNodes,
  goesThrough,
  holdSlice,
  partAt,
  pathKey,
  resolvePart,
  stageSlice,
} from "./tree.svelte";
import { cancelTurn, endTurn, turning } from "./turn.svelte";

// Opening a document, and pointing the tools at a node in it. Both end every
// state measured in the old terms — the turn, the float, the selection.

export function loadSprite(sprite: SpriteFile, file: string | null) {
  // Opening another document abandons a turn in flight. Left running, its source
  // is still the OLD sprite, and the next touch of the dial would replace what
  // was just opened with a rotated copy of what was closed. A menu describes a
  // moment, and that moment is over too.
  endTurn();
  endPerspective();
  dropFloat();
  closeMenu();
  // Per-document view state resets WITH the document. These used to survive, so
  // opening sprite B carried sprite A's variant and animation name over — and the
  // preview badge could name an animation the new sprite never had.
  editor.variant = null;
  editor.decals = null;
  editor.animation = null;
  editor.playing = false;
  editor.playhead = 0;
  Object.assign(editor, seenAsFiled(sprite));
  editor.file = file;
  editor.opened++;
  editor.frame = 0;
  editor.path = [];
  editor.shown = {};
  editor.hidden = {};
  editor.picked = [];
  editor.mirrors = {};
  editor.dirty = false;
  editor.ink = Object.keys(sprite.palette)[0] ?? TRANSPARENT;
  editor.ink2 = TRANSPARENT;
  emptySelection();
  resetMarks();
  resetHistory();
}

/**
 * Whether taking a newer copy of the file now would pull something out from
 * under a person: unsaved edits, or a mode or a float measured in the copy
 * they are holding.
 */
export const holdingWork = (): boolean =>
  editor.dirty || turning.on || perspective.on || floating.on;

/**
 * Take a newer copy of the open file — the model wrote it, or another tab —
 * as ONE step undo can take back, so a write from outside is never a thing
 * that happened to you without a way back. The view stays where it was, as
 * far as the new copy still has it; the document is clean, since it now is
 * what is on disk.
 */
export function adoptFromDisk(sprite: SpriteFile) {
  putBack(sprite);
  editor.dirty = false;
}

/** The whole document replaced by another copy of it, as one step undo can take back. A mode or a
 *  float over the old one ends: the next nudge of it would put back what it was lifted from. */
export function putBack(sprite: SpriteFile) {
  cancelTurn();
  endPerspective();
  dropFloat();
  closeMenu();
  commitFiled(sprite);
  settle();
}

/**
 * Point the tools at another node.
 *
 * Everything that is measured in the old node's terms has to move with it: the
 * frame index is clamped to a strip that may be shorter, the selection is a set
 * of cells in the old node's grid, and the ink is a character in the old node's
 * palette — parts keep their own, so a `B` on the body and a `B` on the door are
 * not the same colour. A selection through every slice is of each of them, so from one to
 * another it stays, a block on the move with it.
 */
export function selectNode(path: readonly string[]) {
  // A borrowed part has no body to enter, but it is still a thing you can pick
  // up: moved, mirrored, reordered, removed. Selecting and drawing-on are two
  // different questions, and only the second one it has to answer no to.
  const part = path.length ? partAt(path) : null;
  const node =
    path.length && part && isPartRef(part) ? resolvePart(part.use) : nodeAt(editor.sprite, path);
  if (!node && !(part && isPartRef(part))) return;
  endPerspective();
  if (!goesThrough() || !goesThrough(path) || pathKey(path) === pathKey(editor.path))
    clearSelection();
  editor.path = [...path];
  editor.looked = null;
  editor.picked = path.length && partAt(path) ? [pathKey(path)] : [];
  if (!node) return;
  editor.frame = Math.min(editor.frame, node.frames.length - 1);
  const has = allChars(node);
  dropInks((ch) => !has.has(ch), Object.keys(node.palette)[0]);
}

/** Look at slice `n`, and have it in hand to draw on unless a part is, which stays in hand and where it
 *  is. There is none past either end, and a level has none. */
export function lookAtSlice(n: number) {
  if (levelOf(editor.path) !== null || n < 0 || n >= depthOf(editor.sprite)) return;
  if (!partAt(editor.path)) return selectNode(n ? slicePath(n) : []);
  if (n === stageSlice()) return;
  // What is selected is of the part, on its own slice.
  clearSelection();
  holdSlice(n);
}

/** Look at the slice `by` further back. */
export const stepSlice = (by: number) => lookAtSlice(stageSlice() + by);

/**
 * Add a part to the picked set, or take it out — shift-click, as in any list.
 * The one added is selected, since the tools have to point somewhere; taking
 * out the selected one hands that to the last of the rest.
 */
export function pickNode(path: readonly string[]) {
  if (!path.length || !partAt(path)) return selectNode(path);
  const key = pathKey(path);
  const rest = editor.picked.filter((k) => k !== key);
  if (rest.length === editor.picked.length) {
    selectNode(path);
    editor.picked = [...rest, key];
  } else if (rest.length) {
    selectNode(rest[rest.length - 1].split("/"));
    editor.picked = rest;
  }
}

/** Pick these parts, by path key, and select the first. */
export function pickParts(keys: readonly string[]) {
  if (!keys.length) return;
  selectNode(keys[0].split("/"));
  editor.picked = keys.filter((k, i) => keys.indexOf(k) === i);
}

/** Pick every part, at every depth, and select the first. */
export function pickAllParts() {
  pickParts(
    allNodes()
      .flatMap(({ node, path }) => (node.parts ?? []).map((p) => pathKey([...path, p.name])))
      .filter((k) => partAt(k.split("/"))),
  );
}

export function newSprite(name: string, w: number, h: number) {
  loadSprite(blankSprite(name, w, h), null);
}

export function rename(name: string) {
  if (!name || name === editor.sprite.name) return;
  commit({ ...editor.sprite, name });
}
