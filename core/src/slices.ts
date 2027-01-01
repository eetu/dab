import { cutOf, gridOf, uncuttable, wayOf } from "./cuts.ts";
import { decalNames, withGrids } from "./decals.ts";
import { depthOf, type Slice, type SpriteBody, TRANSPARENT, type Way } from "./format.ts";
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

/** A slice put in right behind slice `after` (0 the sprite's own grid, the front), a copy of it
 *  without its decals, which are on what shows. */
export function addSlice<T extends SpriteBody>(s: T, after = s.slices?.length ?? 0): T {
  const slices = [...(s.slices ?? [])];
  const at = Math.max(0, Math.min(after, slices.length));
  const from = at === 0 ? s.frames : slices[at - 1].frames;
  const copy: Slice = { frames: from.map((f) => [...f]) };
  slices.splice(at, 0, copy);
  return patch(s, { slices });
}

/** Slice `n` named `to`, a label only: its path is still `#n`. An empty name takes it off. */
export function renameSlice<T extends SpriteBody>(s: T, n: number, to: string): T {
  const slice = s.slices?.[n - 1];
  const name = to.trim() || undefined;
  if (!slice || slice.name === name) return s;
  const { name: _, ...rest } = slice;
  const next: Slice = name ? { name, ...rest } : rest;
  return patch(s, { slices: s.slices?.map((l, i) => (i === n - 1 ? next : l)) });
}

/** Its slices going `way` from its grid, as they are drawn: the thing is turned. */
export function stackSlices<T extends SpriteBody>(s: T, way: Way): T {
  return wayOf(s) === way ? s : patch(s, { stack: stackOf(way) });
}

/** The same voxels cut so the slices go `way`, to be drawn on from there; the thing stays as it
 *  is. The slices' names go, since they named other slices. As it is if it cannot be
 *  (`uncuttable`). */
export function recutSlices<T extends SpriteBody>(s: T, way: Way): T {
  if (uncuttable(s) || wayOf(s) === way) return s;
  const from = cutOf(wayOf(s), s.w, s.h, depthOf(s));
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
  return patch(s, {
    ...{ w, h, decals: undefined, ...front },
    stack: stackOf(way),
    slices: slices.length ? slices : undefined,
  });
}

/** Slice `n` (1 right behind the front) taken out; the last one gone, the key goes too. */
export function removeSlice<T extends SpriteBody>(s: T, n: number): T {
  const slices = (s.slices ?? []).filter((_, i) => i !== n - 1);
  return patch(s, { slices: slices.length ? slices : undefined });
}
