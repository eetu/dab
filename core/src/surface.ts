import { TRANSPARENT } from "./format.ts";

// The surface of a drawing in slices: a cell is on it if nothing is before it, from one of six sides.
// Paint is on a surface, so where the same thing is made anew a little thinner or thicker, it is the
// surface that says where the paint goes.

/** x, y and the slice. */
export type Voxel = readonly [number, number, number];
/** The rows of each slice, of one frame. */
export type Solid = readonly (readonly string[])[];

/** The way out on each of the six sides, the slices' own two first. */
const OUT: readonly Voxel[] = [[0, 0, -1], [0, 0, 1], [0, -1, 0], [0, 1, 0], [-1, 0, 0], [1, 0, 0]]; // prettier-ignore

const on = ([x, y, z]: Voxel, [i, j, k]: Voxel, n: number): Voxel => [x + n * i, y + n * j, z + n * k]; // prettier-ignore
const charAt = (solid: Solid, [x, y, z]: Voxel): string | undefined => solid[z]?.[y]?.[x];
const has = (solid: Solid, at: Voxel) => (charAt(solid, at) ?? TRANSPARENT) !== TRANSPARENT;

function isSeen(solid: Solid, at: Voxel, out: Voxel): boolean {
  for (let n = 1; ; n++) {
    const before = charAt(solid, on(at, out, n));
    if (before === undefined) return true;
    if (before !== TRANSPARENT) return false;
  }
}

/** How far in the surface may be sought: halfway through the thing, past which it is the other side's. */
function halfway(solid: Solid, at: Voxel, out: Voxel): number {
  let last = 0;
  for (let n = 1; charAt(solid, on(at, out, -n)) !== undefined; n++)
    if (has(solid, on(at, out, -n))) last = n;
  return Math.ceil((last + 1) / 2);
}

/** The surface nearest to `at`, in or out, at most `reach` away; null if there is none. */
function nearest(solid: Solid, at: Voxel, out: Voxel, reach: number): Voxel | null {
  let n = 0;
  for (let far = 1; !has(solid, on(at, out, n)); far++) {
    if (far > reach) return null;
    n = has(solid, on(at, out, -far)) ? -far : far;
  }
  let top = n;
  while (has(solid, on(at, out, top + 1))) top++;
  // Further out than that, it is something else that stands on it.
  return on(at, out, top > reach ? n : top);
}

/** Where paint on the surface of `from` is on that of `to`, for each cell of `paint` that is in sight in
 *  `from` and as it was `painted`: null where there is none left. `at` says where a cell of `from` is in
 *  `to`. All of the paint is taken to be on the side that most of it is seen from, so that what was
 *  drawn together stays so. */
export function surfaceOf(
  from: Solid,
  painted: Solid,
  to: Solid,
  paint: readonly Voxel[],
  at: (cell: Voxel) => Voxel,
): Map<Voxel, Voxel | null> {
  const sides = OUT.map((out) => ({
    out,
    seen: new Set(paint.filter((p) => [from, painted].every((s) => isSeen(s, p, out)))),
  }));
  sides.sort((a, b) => b.seen.size - a.seen.size);
  const where = new Map<Voxel, Voxel | null>();
  for (const p of paint) {
    const side = sides.find(({ seen }) => seen.has(p));
    if (side) where.set(p, nearest(to, at(p), side.out, halfway(from, p, side.out)));
  }
  return where;
}
