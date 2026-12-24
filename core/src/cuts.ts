import { depthOf, type SpriteBody, type Way } from "./format.ts";

// How a sprite's slices lie in the thing they make: one table, read by `voxelsOf` and by
// `recutSlices`, so what is shown and what is cut agree.

/** The ways slices can go from the grid, in the order an editor offers them. */
export const WAYS: readonly Way[] = ["back", "down", "left"];

export const wayOf = (s: SpriteBody): Way => s.stack ?? "back";

/** The box `w` × `h` × `d` a cut fills, indexed as `Voxels.px` is, and the step in that index
 *  from one slice, column and row to the next, counted from `base`. */
export type Cut = {
  w: number;
  h: number;
  d: number;
  base: number;
  slice: number;
  col: number;
  row: number;
};

/** A grid `gw` × `gh`, `deep` slices with it, going `way`. */
export function cutOf(way: Way, gw: number, gh: number, deep: number): Cut {
  if (way === "down") return { w: gw, h: deep, d: gh, base: 0, slice: gw, col: 1, row: gw * deep };
  const [w, d] = way === "left" ? [deep, gw] : [gw, deep];
  const floor = w * gh;
  const front = (d - 1) * floor;
  return way === "left"
    ? { w, h: gh, d, base: front + w - 1, slice: -1, col: -floor, row: w }
    : { w, h: gh, d, base: front, slice: -floor, col: 1, row: w };
}

/** The grid, and how many slices with it, that a box is when cut `way`. */
export const gridOf = (way: Way, { w, h, d }: Pick<Cut, "w" | "h" | "d">) =>
  way === "down" ? { w, h: d, deep: h } : way === "left" ? { w: d, h, deep: w } : { w, h, deep: d };

/** Why `s` cannot be cut another way (`recutSlices`); null if it can. */
export const uncuttable = (s: SpriteBody): string | null => {
  if (depthOf(s) === 1 && !s.stack) return "it has no slices";
  if (s.parts?.length) return "its parts lie on this grid";
  return s.levels?.length ? "its levels are of this grid" : null;
};

/** A cell of a slice: which slice (0 the grid), its column and its row. */
export type Spot = { slice: number; x: number; y: number };

/** Where the voxel at `p`, of a `box` cut `from`, is once the box is cut `to`. */
export function spotIn(from: Way, to: Way, box: Pick<Cut, "w" | "h" | "d">, p: Spot): Spot {
  if (from === to) return p;
  const [right, back] = [box.w - 1, box.d - 1];
  const [x, y, z] =
    from === "down"
      ? [p.x, p.slice, p.y]
      : from === "left"
        ? [right - p.slice, p.y, back - p.x]
        : [p.x, p.y, back - p.slice];
  if (to === "down") return { slice: y, x, y: z };
  return to === "left" ? { slice: right - x, x: back - z, y } : { slice: back - z, x, y };
}
