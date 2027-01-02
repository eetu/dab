import {
  blockIn,
  cutOf,
  flipIn,
  gridOf,
  NOTHING,
  type Resolve,
  spanOf,
  type Spot,
  uncuttable,
  wayOf,
} from "./cuts.ts";
import { decalNames, withGrids } from "./decals.ts";
import {
  depthOf,
  type Flip,
  isPartRef,
  type Part,
  type Slice,
  sliceBody,
  type SpriteBody,
  TRANSPARENT,
  type Way,
} from "./format.ts";
import { patch } from "./patch.ts";

// Slices: a sprite in depth (see `Slice`). A new one is a copy of the one in front of it, as a
// new level is derived and then drawn over: what lies a voxel further back mostly has the
// outline of what lies in front of it, and redrawing that from nothing is the slow part.

/** Grids of one size, the front first, looked through as if empty cells were clear: at each place
 *  the first cell with anything in it. */
export function seenThrough(grids: readonly (readonly string[])[]): string[] {
  const [front = [], ...behind] = grids;
  return front.map((row, y) =>
    [...row]
      .map((ch, x) =>
        ch === TRANSPARENT ? (behind.find((rows) => rows[y][x] !== TRANSPARENT)?.[y][x] ?? ch) : ch,
      )
      .join(""),
  );
}

/** `way` as a file writes it: `back` goes without saying. */
const stackOf = (way: Way) => (way === "back" ? undefined : way);

/** Every slice of a body, its own grid the first. */
const slicesOf = (s: SpriteBody): Slice[] => [
  { ...(s.front && { name: s.front }), frames: s.frames, ...(s.decals && { decals: s.decals }) },
  ...(s.slices ?? []),
];

/** `s` made of these slices, the first its own grid, each of its parts on the slice `goes` says. */
const madeOf = <T extends SpriteBody>(
  s: T,
  [front, ...slices]: Slice[],
  goes: (z: number) => number,
): T =>
  patch(s, {
    front: front.name,
    frames: front.frames,
    decals: front.decals,
    slices: slices.length ? slices : undefined,
    ...(s.parts && {
      parts: s.parts.map((p) => {
        const slice = goes(p.z ?? 0);
        return slice === (p.z ?? 0) ? p : placed(p, { ...p, slice }, p.flip);
      }),
    }),
  });

/** A slice put in right behind slice `after` (0 the sprite's own grid, the front; -1 before it): a
 *  copy of that one without its decals, which are on what shows, or `blank`. Parts behind it go a
 *  slice further back. */
export function addSlice<T extends SpriteBody>(
  s: T,
  after = s.slices?.length ?? 0,
  blank = false,
): T {
  const slices = slicesOf(s);
  const at = Math.max(-1, Math.min(after, slices.length - 1)) + 1;
  const from = slices[Math.max(0, at - 1)].frames;
  const frames = from.map((rows) =>
    rows.map((row) => (blank ? TRANSPARENT.repeat(row.length) : row)),
  );
  slices.splice(at, 0, { frames });
  return madeOf(s, slices, (z) => (z < at ? z : z + 1));
}

/** Where slice `n` is once slice `from` is taken out and put in as slice `to`. */
export function sliceMoved(n: number, from: number, to: number): number {
  if (n === from) return to;
  if (from < to) return n > from && n <= to ? n - 1 : n;
  return n >= to && n < from ? n + 1 : n;
}

/** Slice `from` put in as slice `to`, 0 the front, with its name, its decals and the parts that begin
 *  on it; those between are a slice nearer or further back. */
export function moveSlice<T extends SpriteBody>(s: T, from: number, to: number): T {
  const slices = slicesOf(s);
  const there = (n: number) => Number.isInteger(n) && n >= 0 && n < slices.length;
  if (from === to || !there(from) || !there(to)) return s;
  slices.splice(to, 0, ...slices.splice(from, 1));
  return madeOf(s, slices, (z) => sliceMoved(z, from, to));
}

/** Slice `n` named `to`, a label only: its path is still its place. An empty name takes it off. */
export function renameSlice<T extends SpriteBody>(s: T, n: number, to: string): T {
  const slices = slicesOf(s);
  const name = to.trim() || undefined;
  if (!slices[n] || slices[n].name === name) return s;
  const { name: _, ...rest } = slices[n];
  slices[n] = name ? { name, ...rest } : rest;
  return madeOf(s, slices, (z) => z);
}

/** Its slices going `way` from its grid, as they are drawn: the thing is turned. */
export function stackSlices<T extends SpriteBody>(s: T, way: Way): T {
  return wayOf(s) === way ? s : patch(s, { stack: stackOf(way) });
}

/** A part put at `p` of its parent, mirrored so. */
export function placed<P extends Part>(part: P, p: Spot, flip: Flip | undefined): P {
  const { z: _z, flip: _f, ...rest } = part;
  const at = { x: p.x, y: p.y, ...(p.slice && { z: p.slice }), ...(flip && { flip }) };
  return { ...rest, ...at } as P;
}

/** The same voxels cut so the slices go `way`, to be drawn on from there, its parts where they
 *  were; the thing stays as it is. The slices' names go, since they named other slices. As it is if
 *  it cannot be (`uncuttable`). */
export function recutSlices<T extends SpriteBody>(s: T, way: Way, resolve: Resolve = NOTHING): T {
  if (uncuttable(s, resolve) || wayOf(s) === way) return s;
  return patch(cutOver(s, wayOf(s), way, resolve), { stack: stackOf(way) });
}

const GRIDS = new WeakMap<SpriteBody, Map<number, SpriteBody | null>>();
/** Slice `n` of a body as a flat one, 0 its own grid; null past either end. The same one each time it
 *  is asked for. */
export function gridAt(s: SpriteBody, n: number): SpriteBody | null {
  if (!n) return s;
  const kept = GRIDS.get(s) ?? new Map<number, SpriteBody | null>();
  GRIDS.set(s, kept);
  const grid = kept.get(n);
  if (grid !== undefined) return grid;
  const made = sliceBody(s, n);
  kept.set(n, made);
  return made;
}

const KEPT = new WeakMap<SpriteBody, Partial<Record<Way, SpriteBody>>>();
/** `s` alone, without its parts, as it is in a thing cut `way`. The same one each time it is asked
 *  for. */
export function cutAs(s: SpriteBody, way: Way): SpriteBody {
  if (wayOf(s) === way) return s;
  const kept = KEPT.get(s) ?? {};
  KEPT.set(s, kept);
  const alone = patch(s, { parts: undefined, levels: undefined });
  return (kept[way] ??= patch(cutOver(alone, wayOf(s), way, NOTHING), { stack: stackOf(way) }));
}

/** A body cut `was`, and its parts, cut `way`. */
function cutOver<T extends SpriteBody>(s: T, was: Way, way: Way, resolve: Resolve): T {
  const from = cutOf(was, s.w, s.h, depthOf(s));
  const { w, h, deep } = gridOf(way, from);
  const to = cutOf(way, w, h, deep);
  const grids = [s, ...(s.slices ?? [])];
  /** What every slice has in each frame, by slice and frame, cut the other way. */
  const recut = (of: (grid: SpriteBody | Slice, f: number) => readonly string[] | undefined) => {
    const cut = s.frames.map((_, f) => {
      const box = new Array<string>(w * h * deep).fill(TRANSPARENT);
      grids.forEach((grid, n) => {
        of(grid, f)?.forEach((row, y) => {
          const at = from.base + n * from.slice + y * from.row;
          for (let x = 0; x < row.length; x++) box[at + x * from.col] = row[x];
        });
      });
      return Array.from({ length: deep }, (_, n) =>
        Array.from({ length: h }, (_, y) => {
          const at = to.base + n * to.slice + y * to.row;
          let row = "";
          for (let x = 0; x < w; x++) row += box[at + x * to.col];
          return row;
        }),
      );
    });
    return Array.from({ length: deep }, (_, n) => cut.map((l) => l[n]));
  };
  const frames = recut((grid, f) => grid.frames[f]);
  const decals = decalNames(s).map(
    (name) => [name, recut((grid, f) => grid.decals?.[name]?.[f])] as const,
  );
  const [front, ...slices] = frames.map((own, n) =>
    withGrids(own, Object.fromEntries(decals.map(([name, all]) => [name, all[n]]))),
  );
  const parts = s.parts?.map((p) => {
    const span = spanOf(p, was, resolve);
    const body = isPartRef(p) ? p : cutOver(p, was, way, resolve);
    const at = { slice: p.z ?? 0, x: p.x, y: p.y };
    return span ? placed(body, blockIn(was, way, from, at, span), flipIn(was, way, p.flip)) : p;
  });
  return patch(s, {
    ...{ w, h, front: undefined, decals: undefined, ...front },
    slices: slices.length ? slices : undefined,
    ...(parts && { parts }),
  });
}

/** Slice `n` taken out, 0 the front, where the one behind it is the front then; the only one stays.
 *  Parts behind it come a slice nearer. */
export function removeSlice<T extends SpriteBody>(s: T, n: number): T {
  const slices = slicesOf(s);
  if (!slices[n] || slices.length === 1) return s;
  slices.splice(n, 1);
  return madeOf(s, slices, (z) => (z > n ? z - 1 : z));
}
