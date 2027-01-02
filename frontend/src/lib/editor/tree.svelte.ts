import {
  animationFrames,
  decalRows,
  decalsOf,
  depthOf,
  groupBox,
  isPartRef,
  levelOf,
  levelPath,
  mirrors,
  nodeAt,
  type Part,
  type Placement,
  seenThrough,
  sliceOf,
  slicePath,
  spanOf,
  type SpriteBody,
  type SpriteFile,
  uncuttable,
  wayOf,
  withDecalRows,
  withDecals,
  withNode,
} from "dab-core";

import { editor, SELECTING } from "./state.svelte";

// Every operation in the editor is applied to the node at `editor.path` through
// `withNode`, so a tool that knows nothing about parts edits one correctly. The
// only thing the tools gain is the coordinate the canvas hands them, which is
// already in the active node's own pixels.

export const pathKey = (path: readonly string[]): string => path.join("/");

/** The part at the selected path, when it is one that borrows its pixels. */
export function activeRef(): (Placement & { use: string }) | null {
  const part = editor.path.length ? partAt(editor.path) : null;
  return part && isPartRef(part) ? part : null;
}

/**
 * The node whose palette, frames and animations the panels are about.
 *
 * For a borrowed part that is the sprite it borrows — showing its own colours
 * is the truth about what is drawn there, and every operation below refuses to
 * write to it, so a read-only view is safe and a blank one would be a lie.
 */
export function activeNode(): SpriteBody {
  const ref = activeRef();
  if (ref) return resolvePart(ref.use) ?? editor.sprite;
  const node = nodeAt(editor.sprite, editor.path) ?? editor.sprite;
  // A level plays the sprite's animations, so the panels show those — read
  // here, written through `commitShared`, never stored on the level.
  return levelOf(editor.path) !== null ? { ...node, animations: editor.sprite.animations } : node;
}

/** Whether the tools are on a level or a slice: a node that stands for the whole
 *  subject (at another size, or further back) rather than a piece of it. */
export const onWhole = (): boolean =>
  levelOf(editor.path) !== null || sliceOf(editor.path) !== null;

/** What the canvas draws: the level in hand, alone, or the sprite with its parts, at a slice. */
export const stageNode = (): SpriteBody =>
  levelOf(editor.path) === null
    ? editor.sprite
    : (nodeAt(editor.sprite, editor.path) ?? editor.sprite);

/** The slice the canvas is at: the one in hand, or with a part in hand the one looked at, which is
 *  where the part begins until `<`, `>` or the cut goes elsewhere. */
export function stageSlice(): number {
  const n = sliceOf(editor.path);
  if (n !== null || !partAt(editor.path)) return n ?? 0;
  const { looked, side } = editor;
  const held = looked?.part === pathKey(editor.path) && looked.side === side;
  const at = held ? looked.n : nodeOrigin(editor.path).z;
  return ownSlice(at);
}

/** Look at slice `n` and leave the part in hand where it is. */
export function holdSlice(n: number) {
  editor.looked = { part: pathKey(editor.path), side: editor.side, n };
}

/** The sprite's own slice nearest to `n`, where what reaches out of the sprite is seen. */
const ownSlice = (n: number): number => Math.max(0, Math.min(n, depthOf(editor.sprite) - 1));

/** Which side of the slice looked at the part in hand is, or null where it is on it. */
export function partAside(): "before" | "after" | null {
  const part = partBox(editor.path);
  const at = stageSlice();
  if (!part) return null;
  if (at < ownSlice(part.z)) return "after";
  return at > ownSlice(part.z + part.deep - 1) ? "before" : null;
}

/** Why the part in hand cannot be drawn on where the canvas is, or null: its grid is on one slice. */
export function offSlice(): string | null {
  const part = partBox(editor.path);
  if (!part || part.borrowed) return null;
  // Turned front for back, its own grid is the last of its slices.
  const on = part.z + (mirrors(partAt(editor.path)?.flip).d ? part.deep - 1 : 0);
  const at = stageSlice();
  const name = (n: number) => `${sliceWord()} ${n}`;
  if (at === ownSlice(on)) return null;
  return `${editor.path.join("/")} is on ${name(ownSlice(on))}, and you are on ${name(at)}: go there to draw on it`;
}

/** The path of the grid that the canvas has under the parts: a level's, a slice's or the sprite's. */
export const stagePath = (): string[] => {
  if (levelOf(editor.path) !== null) return editor.path;
  const n = stageSlice();
  return n ? slicePath(n) : [];
};

/** Where frame and animation edits land: the sprite itself when a level or a slice
 *  is being drawn, because every one steps with it. */
export const sharedPath = (): string[] => (onWhole() ? [] : editor.path);

/** The node whose colours, size and frames are in hand: the sprite itself when a slice is being
 *  drawn, since those are every slice's. A colour dropped from a slice alone would leave the front
 *  drawn in a colour that is gone. */
export const bodyPath = (): string[] => (sliceOf(editor.path) !== null ? [] : editor.path);

/** Where a node's top-left sits in the sprite's own coordinates, and `z`, the slice it begins on. */
export function nodeOrigin(path: readonly string[]): { x: number; y: number; z: number } {
  let node: SpriteBody = editor.sprite;
  let x = 0;
  let y = 0;
  let z = 0;
  for (const name of path) {
    const part = (node.parts ?? []).find((p) => p.name === name);
    if (!part) break;
    x += part.x;
    y += part.y;
    z += part.z ?? 0;
    // A borrowed part is a leaf: it sits somewhere, but there is nothing under
    // it to walk into.
    if (isPartRef(part)) break;
    node = part;
  }
  return { x, y, z };
}

/** The box a part fills as the sprite is sliced, and how many slices it is `deep`; null for no part,
 *  or one that borrows a sprite the folder has not got. */
export function partBox(path: readonly string[]) {
  const part = partAt(path);
  const span = part && spanOf(part, wayOf(editor.sprite), resolvePart);
  return span && { ...nodeOrigin(path), ...span, borrowed: isPartRef(part) };
}

/** The part at a path, and the parent that holds it. */
export function partAt(path: readonly string[]): Part | null {
  if (!path.length) return null;
  const parent = nodeAt(editor.sprite, path.slice(0, -1));
  return parent?.parts?.find((p) => p.name === path[path.length - 1]) ?? null;
}

/** Every sprite in the folder, by name — what a `use` part draws. Kept current
 *  by whoever loaded the folder; core has no folder, so this is the editor's. */
export const sheet = $state({ byName: {} as Record<string, SpriteFile> });
export const resolvePart = (name: string): SpriteFile | null => sheet.byName[name] ?? null;

const met: Record<string, SpriteFile> = {};
/** The same, or as it last was of one that has gone from the folder since: a sprite turned to another
 *  side while it was there is turned back by where its parts are, before it is saved. */
export const knownPart = (name: string): SpriteFile | null => {
  const sprite = resolvePart(name);
  if (sprite) met[name] = sprite;
  return sprite ?? met[name] ?? null;
};

/** Why a sprite, the open one unless said, cannot be drawn on from another side, or null. */
export const unturnable = (sprite: SpriteFile = editor.sprite): string | null => {
  const why = uncuttable(sprite, knownPart);
  // Of a sprite in depth, core speaks of its levels there, which a person knows as its sizes.
  const sizes = sprite.levels?.length && (depthOf(sprite) > 1 || sprite.stack);
  return why && sizes ? "its other sizes are drawn from this side only" : why;
};

/** The frame a node shows: the active one follows the frame strip, the rest sit
 *  where they were put. Clamped, because a part's strip is its own length. */
export function frameOf(
  path: readonly string[],
  node: SpriteBody,
  active: number = editor.frame,
  step: number = editor.playing ? editor.playhead : stepOf(active),
): number {
  const clamp = (i: number) => Math.max(0, Math.min(i, node.frames.length - 1));
  const key = pathKey(path);
  if (key === pathKey(editor.path)) return clamp(active);
  // A slice is at the frame its sprite is.
  const want = editor.shown[sliceOf(path) === null ? key : ""];
  if (typeof want === "number") return clamp(want);
  // A part plays an animation: the one chosen for it, or — nothing chosen — the
  // one being played, if it has one by that name. Several animations on one
  // play head, each node stepping through its own run of the same name.
  const chosen = typeof want === "string" && want.startsWith("play:");
  const play = chosen ? want.slice("play:".length) : want === undefined ? editor.animation : null;
  const run = play ? node.animations?.[play] : undefined;
  if (run?.length && (chosen || step >= 0)) return clamp(run[Math.max(0, step) % run.length]);
  // Otherwise it plays along with the subject, as far as it has frames — which
  // is what the export, a flatten and a consumer all do with a part nobody
  // posed. The frame being drawn is the subject's when its strip is the
  // subject's length: the subject itself, or a part lifted out of it, which has
  // its frames. A strip of another length is the part's own timeline (a screen
  // flickering on inside a still TV), whose frame numbers name none of the
  // subject's, so the subject stays on its first.
  const subject = activeNode().frames.length === stageNode().frames.length ? active : 0;
  return clamp(subject);
}

/** Where `frame` is in the run selected — the step a part playing alongside
 *  shows — or -1 when it is not in it, or nothing is selected. */
export function stepOf(frame: number): number {
  const run = editor.animation ? animationFrames(activeNode(), editor.animation) : null;
  return run ? run.indexOf(frame) : -1;
}

/** The box the whole assembly fills, in the sprite's coordinates. Negative
 *  offsets and parts past the edge are normal, so this is what frames the view. */
export const stageBox = () => {
  const node = stageNode();
  return node === editor.sprite
    ? groupBox(node, resolvePart)
    : { x: 0, y: 0, w: node.w, h: node.h };
};

/**
 * Sprites in the folder with a `use` part naming this one.
 *
 * A rename moves one file and touches nothing else, so renaming a shared part
 * turns every reference to it into a missing one. The editor is the only place
 * that has the whole folder in hand, so it is the only place that can say so —
 * and it warns rather than rewriting, because rewriting other documents from one
 * gesture is the thing this whole design is arranged to avoid.
 */
export function usedBy(name: string): string[] {
  const hits: string[] = [];
  const walk = (n: SpriteBody): boolean =>
    (n.parts ?? []).some((p) => (isPartRef(p) ? p.use === name : walk(p)));
  for (const sprite of Object.values(sheet.byName)) {
    if (sprite.name !== name && walk(sprite)) hits.push(sprite.name);
  }
  return hits.sort();
}

/** The frame of the ACTIVE node the tools are working on. */
export const frameNow = (): number => frameOf(editor.path, activeNode());

/** The variant whose decals the tools draw, while it is the one shown; or null, and they draw what
 *  every variant shares. */
export const decalsNow = (): string | null =>
  editor.decals !== null && editor.decals === editor.variant ? editor.decals : null;

/** One frame of what the tools draw on. */
const rowsAt = (node: SpriteBody, frame: number): string[] => {
  const variant = decalsNow();
  return variant === null ? node.frames[frame] : decalRows(node, variant, frame);
};

/** A node as the tools have it: with decals in hand, those for its drawing. */
export const drawnOn = (node: SpriteBody): SpriteBody => {
  const variant = decalsNow();
  return variant === null ? node : decalsOf(node, variant);
};

/** `node` with what was `drawnOn` it. */
export const putOn = (node: SpriteBody, drawn: SpriteBody): SpriteBody => {
  const variant = decalsNow();
  return variant === null ? drawn : withDecals(node, variant, drawn);
};

export const rowsNow = (): string[] => rowsAt(activeNode(), frameNow());

/** Whether the node the tools point at is one of the hidden ones. Nothing may
 *  write to it: a change you cannot see is a change you did not make on purpose. */
export const activeHidden = (): boolean => isHidden(editor.path);

/** Whether a node's own grid is out of sight. The sprite's own hides its slices too. */
export const isHidden = (path: readonly string[]): boolean =>
  !!editor.hidden[pathKey(path)] || (sliceOf(path) !== null && !!editor.hidden[""]);

/**
 * Whether this node can be drawn on at all, and why not when it cannot.
 *
 * Two reasons, and both have to SAY so rather than swallow the stroke: a
 * hidden node would take a change you could not see, and a borrowed one would
 * take a change into a document that is not open.
 */
export function readOnly(): string | null {
  const ref = activeRef();
  if (ref) return `${editor.path.join("/")} draws ${ref.use} — open that sprite to change it`;
  if (activeHidden()) return `${gridName()} is hidden — show it to draw on it`;
  return null;
}

/** Refuse, and say which of the two reasons it was. */
export function blocked(): boolean {
  const why = readOnly();
  if (why) {
    editor.status = why;
    editor.statusBad = true;
  }
  return !!why;
}

/** Whether a node is one of a sprite's slices, its own grid the front one. */
export const onSlices = (path: readonly string[] = editor.path): boolean =>
  !!editor.sprite.slices?.length && (!path.length || sliceOf(path) !== null);

/** What a slice is called: a layer from the side the file has them from, and from any other a section,
 *  which goes across the layers or counts them from the far end. */
export const sliceWord = (): "layer" | "section" =>
  editor.side === editor.cut.side ? "layer" : "section";

/** What the node at `path` is called on screen: a part by its path, a level and a slice without the
 *  signs their paths have. */
export function nodeName(path: readonly string[]): string {
  const n = sliceOf(path);
  if (n !== null) return `${sliceWord()} ${n}`;
  return levelOf(path) ?? (path.join("/") || editor.sprite.name);
}

/** What the grid drawn on is called: the front of a sprite in depth is a layer like the rest. */
export const gridName = (): string =>
  onSlices() && editor.sprite.slices?.length
    ? `${sliceWord()} ${sliceOf(editor.path) ?? 0}`
    : nodeName(editor.path);

/** Why nothing here can be selected through every slice, or null. */
export const noThrough = (): string | null =>
  onSlices()
    ? null
    : `a ${levelOf(editor.path) === null ? "part" : "size"} has no layers to go through`;

/** Whether a selection there goes through every slice. Only with a tool that selects in hand, so
 *  nothing is cut from the other slices while the pencil is. */
export const goesThrough = (path: readonly string[] = editor.path): boolean =>
  editor.through && SELECTING.includes(editor.tool) && onSlices(path);

/** The frame in hand of a node. */
export type Grid = { path: string[]; rows: string[] };

/** What a selection's verbs work on: the grid in hand, or that of every slice, the front first. */
export function gridsNow(through = goesThrough()): Grid[] {
  if (!through) return [{ path: [...editor.path], rows: rowsNow() }];
  const slices = editor.sprite.slices ?? [];
  return [[], ...slices.map((_, i) => slicePath(i + 1))]
    .filter((path) => !isHidden(path))
    .map(gridAt);
}

export const gridAt = (path: string[]): Grid => ({
  path,
  rows: rowsAt(nodeAt(editor.sprite, path) ?? editor.sprite, frameNow()),
});

/** What there is to select by looking: the frame in hand, or every slice looked through. */
export const rowsInSight = (): string[] =>
  goesThrough() ? seenThrough(gridsNow().map(({ rows }) => rows)) : rowsNow();

/** The sprite, or `from`, with the frame in hand of these nodes replaced. */
export const withGrids = (grids: readonly Grid[], from: SpriteFile = editor.sprite): SpriteFile => {
  const at = frameNow();
  const variant = decalsNow();
  return grids.reduce(
    (sprite, { path, rows }) =>
      withNode(sprite, path, (n) =>
        variant === null
          ? { ...n, frames: n.frames.map((f, i) => (i === at ? rows : f)) }
          : withDecalRows(n, variant, at, rows),
      ),
    from,
  );
};

/** The sprite with one frame of the active node replaced. Every tool ends here,
 *  and none of them has to know whether it is drawing on a body or a door. */
export const withFrame = (rows: string[]): SpriteFile => withGrids([{ path: editor.path, rows }]);

/** The node above the active one. */
export const parentNode = (): SpriteBody | null =>
  editor.path.length ? nodeAt(editor.sprite, editor.path.slice(0, -1)) : null;

/** Every node in the bundle, root first — which is also the order that decides
 *  whose colour is the one to borrow when two disagree. */
export function allNodes(): { path: string[]; node: SpriteBody }[] {
  const out: { path: string[]; node: SpriteBody }[] = [];
  const walk = (n: SpriteBody, path: string[]) => {
    out.push({ path, node: n });
    for (const p of n.parts ?? []) if (!isPartRef(p)) walk(p, [...path, p.name]);
  };
  walk(editor.sprite, []);
  for (const l of editor.sprite.levels ?? []) out.push({ path: levelPath(l.name), node: l });
  return out;
}
