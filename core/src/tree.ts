import { cutOf, NOTHING, type Resolve, solidIn, spanOf, type Spot, wayOf } from "./cuts.ts";
import {
  depthOf,
  type Flip,
  isPartRef,
  levelOf,
  type Part,
  sliceBody,
  sliceOf,
  type SpriteBody,
  type Way,
} from "./format.ts";
import { patch } from "./patch.ts";
import { placed } from "./slices.ts";

// A path is the list of part names from the root down. `[]` is the sprite
// itself, `["doorL"]` its door, `["doorL", "handle"]` the handle on that door.
// The editor holds one, every operation is applied through `withNode`, and a
// consumer holds each node's frame under the same path — so the same three lines
// address a part in the tool, in the file and in the game. A level and a slice
// are the nodes a path reaches that are not parts: `["@far"]` and `["#1"]`, at
// the top only.

/** The node at a path, or null when the path names nothing — or names a `use`
 *  part, which has no body of its own to reach into. */
export function nodeAt(s: SpriteBody, path: readonly string[]): SpriteBody | null {
  const level = levelOf(path);
  if (level !== null) return s.levels?.find((l) => l.name === level) ?? null;
  const slice = sliceOf(path);
  if (slice !== null) return sliceBody(s, slice);
  let node: SpriteBody = s;
  for (const name of path) {
    const found = (node.parts ?? []).find((p) => p.name === name);
    if (!found || isPartRef(found)) return null;
    node = found;
  }
  return node;
}

/**
 * Apply a pure node transform at a path and rebuild the tree above it.
 *
 * The single mutation entry point, so every operation in core — and every
 * tool in the editor, and any server driving the same vocabulary — works on a
 * part without knowing that parts exist. A path that names nothing returns the
 * sprite unchanged rather than throwing: a stale path is a UI bug, not a reason
 * to lose the document.
 */
export function withNode<T extends SpriteBody>(
  s: T,
  path: readonly string[],
  fn: (node: SpriteBody) => SpriteBody,
): T {
  if (!path.length) return patch(s, fn(s));
  const level = levelOf(path);
  if (level !== null) {
    const levels = s.levels ?? [];
    const i = levels.findIndex((l) => l.name === level);
    if (i < 0) return s;
    const next = [...levels];
    next[i] = patch(levels[i], fn(levels[i]));
    return patch(s, { levels: next });
  }
  // A slice is the sprite's grid further back: its frames and decals are its own, and anything
  // else a tool changes on it (a colour) is the sprite's, which colours every slice.
  const slice = sliceOf(path);
  if (slice !== null) {
    const body = sliceBody(s, slice);
    if (!body) return s;
    const out = fn(body);
    const slices = [...(s.slices ?? [])];
    const { name } = slices[slice - 1];
    const { frames, decals } = out;
    slices[slice - 1] = { ...(name && { name }), frames, ...(decals && { decals }) };
    const shared =
      out.palette !== body.palette || out.variants !== body.variants
        ? { palette: out.palette, variants: out.variants }
        : {};
    return patch(s, { ...shared, slices });
  }
  const parts = s.parts ?? [];
  const i = parts.findIndex((p) => p.name === path[0]);
  if (i < 0) return s;
  const target = parts[i];
  if (isPartRef(target)) return s;
  const next = [...parts];
  next[i] = withNode(target, path.slice(1), fn);
  return patch(s, { parts: next });
}

/**
 * The paths not inside another of them. A set that holds a door and the handle
 * on it moves the handle with the door already; moving both by the same step
 * would move the handle twice.
 */
export function topmost(paths: readonly (readonly string[])[]): string[][] {
  const keys = new Set(paths.map((p) => p.join("/")));
  return paths
    .filter((p) => !p.some((_, i) => i > 0 && keys.has(p.slice(0, i).join("/"))))
    .map((p) => [...p]);
}

/** Shift several parts by one step, each in its parent's pixels — which are the
 *  sprite's own, translated, so the same step is the same distance on screen — and
 *  `dz` slices further back. */
export function moveParts<T extends SpriteBody>(
  s: T,
  paths: readonly (readonly string[])[],
  dx: number,
  dy: number,
  dz = 0,
): T {
  let next = s;
  for (const path of topmost(paths)) {
    if (!path.length || levelOf(path) !== null || sliceOf(path) !== null) continue;
    const name = path[path.length - 1];
    next = withNode(next, path.slice(0, -1), (n) => ({
      ...n,
      parts: n.parts?.map((p) =>
        p.name === name
          ? placed(p, { x: p.x + dx, y: p.y + dy, slice: (p.z ?? 0) + dz }, p.flip)
          : p,
      ),
    }));
  }
  return next;
}

/** A part mirrored so where it stands, or for undefined as it is drawn. */
export function flipPart<T extends SpriteBody>(
  s: T,
  path: readonly string[],
  flip: Flip | undefined,
): T {
  const name = path[path.length - 1];
  return withNode(s, path.slice(0, -1), (n) => ({
    ...n,
    parts: n.parts?.map((p) =>
      p.name === name ? placed(p, { x: p.x, y: p.y, slice: p.z ?? 0 }, flip) : p,
    ),
  }));
}

/** Where a part goes in its parent's draw order: steps nearer the front or the back, or all
 *  the way. */
export type PartOrder = "forward" | "backward" | "front" | "back";

/** A node's draw order: its parts marked `behind`, null for its own grid, then the rest. */
export function drawOrder(n: SpriteBody): (Part | null)[] {
  const parts = n.parts ?? [];
  return [...parts.filter((p) => p.behind), null, ...parts.filter((p) => !p.behind)];
}

/**
 * Move a part through its parent's draw order. The parent's own grid is one of the steps, so a
 * part stepped past it changes sides and `behind` follows: a far leg, drawn whole, goes back
 * behind the body that hides most of it. The parts come back listed in the order they draw.
 */
export function orderPart<T extends SpriteBody>(
  s: T,
  path: readonly string[],
  to: PartOrder,
  steps = 1,
): T {
  if (!path.length || levelOf(path) !== null || sliceOf(path) !== null) return s;
  const name = path[path.length - 1];
  return withNode(s, path.slice(0, -1), (n) => {
    const order = drawOrder(n);
    const from = order.findIndex((p) => p?.name === name);
    if (from < 0) return n;
    const [part] = order.splice(from, 1);
    const at =
      to === "front"
        ? order.length
        : to === "back"
          ? 0
          : Math.max(0, Math.min(order.length, from + (to === "forward" ? steps : -steps)));
    order.splice(at, 0, part);
    const grid = order.indexOf(null);
    const parts = order.flatMap((p, i) => {
      if (!p) return [];
      const next = { ...p };
      if (i < grid) next.behind = true;
      else delete next.behind;
      return [next];
    });
    return { ...n, parts };
  });
}

/** Take several parts out at once. */
export function removeParts<T extends SpriteBody>(s: T, paths: readonly (readonly string[])[]): T {
  let next = s;
  for (const path of topmost(paths)) {
    if (!path.length || levelOf(path) !== null || sliceOf(path) !== null) continue;
    const name = path[path.length - 1];
    next = withNode(next, path.slice(0, -1), (n) => {
      const parts = n.parts?.filter((p) => p.name !== name);
      return { ...n, parts: parts?.length ? parts : undefined };
    });
  }
  return next;
}

/** The frames an animation plays, in order, or null for a name the node has not got.
 *  No silent fallback to the whole strip: that hides a typo. */
export function animationFrames(node: SpriteBody, name: string): number[] | null {
  const animation = node.animations?.[name];
  return animation ? [...animation] : null;
}

export type Box = { x: number; y: number; w: number; h: number };

/** The block a node cut `way` and its parts fill, in its own cells and slices, each from the first to
 *  past the last. */
function blockOf(node: SpriteBody, way: Way, resolve: Resolve): { lo: Spot; hi: Spot } {
  const lo = { x: 0, y: 0, slice: 0 };
  const hi = { x: node.w, y: node.h, slice: depthOf(node) };
  for (const p of node.parts ?? []) {
    const span = spanOf(p, way, resolve);
    if (!span) continue;
    const own = isPartRef(p)
      ? { lo: { x: 0, y: 0, slice: 0 }, hi: { x: span.w, y: span.h, slice: span.deep } }
      : blockOf(p, way, resolve);
    const at = { x: p.x, y: p.y, slice: p.z ?? 0 };
    for (const k of ["x", "y", "slice"] as const) {
      lo[k] = Math.min(lo[k], at[k] + own.lo[k]);
      hi[k] = Math.max(hi[k], at[k] + own.hi[k]);
    }
  }
  return { lo, hi };
}

/**
 * The box a node and its parts fill, in the node's own coordinates, on whichever slices they are.
 *
 * Offsets may be negative and may reach past the parent's edge — a raised lamp
 * sticks out above the bonnet — so this is what the editor frames the view with
 * and what a consumer lays a sheet out with. `resolve` is passed in because core
 * has no folder; a `use` part is a leaf, so its own parts are not expanded.
 */
export function groupBox(node: SpriteBody, resolve: Resolve = NOTHING): Box {
  const { lo, hi } = blockOf(node, wayOf(node), resolve);
  return { x: lo.x, y: lo.y, w: hi.x - lo.x, h: hi.y - lo.y };
}

/** The box it fills as a thing in depth, in voxels right of its own left, down from its top and toward
 *  the front from its back. */
export function solidBox(
  node: SpriteBody,
  resolve: Resolve = NOTHING,
): Box & { z: number; d: number } {
  const way = wayOf(node);
  const { lo, hi } = blockOf(node, way, resolve);
  const span = { w: hi.x - lo.x, h: hi.y - lo.y, deep: hi.slice - lo.slice };
  return solidIn(way, cutOf(way, node.w, node.h, depthOf(node)), lo, span);
}
