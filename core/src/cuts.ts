import {
  depthOf,
  type Flip,
  flipOf,
  isPartRef,
  mirrors,
  type Part,
  type SpriteBody,
  type Way,
} from "./format.ts";

// How a sprite's slices lie in the thing they make: one table, read by `voxelsOf` and by
// `recutSlices`, so what is shown and what is cut agree.

/** What a `use` part draws: the sprite of that name, or null for none. */
export type Resolve = (name: string) => SpriteBody | null;
export const NOTHING: Resolve = () => null;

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

/** A part's grid and how many slices with it, as it lies in a parent cut `way`: one with pixels of
 *  its own goes that way, and a borrowed sprite is cut so. Null if that is not here. */
export function spanOf(p: Part, way: Way, resolve: Resolve = NOTHING): Span | null {
  if (!isPartRef(p)) return { w: p.w, h: p.h, deep: depthOf(p) };
  const s = resolve(p.use);
  return s && gridOf(way, cutOf(wayOf(s), s.w, s.h, depthOf(s)));
}
export type Span = { w: number; h: number; deep: number };

/** The first part that borrows a sprite that is not here, and that sprite's name. */
export const missing = (s: SpriteBody, resolve: Resolve): { name: string; use: string } | null => {
  for (const p of s.parts ?? []) {
    if (!isPartRef(p)) {
      const inner = missing(p, resolve);
      if (inner) return inner;
    } else if (!resolve(p.use)) return p;
  }
  return null;
};

/** Why `s` cannot be cut another way (`recutSlices`); null if it can. Its parts go with it, so each
 *  borrowed one has to be here to be measured. */
export const uncuttable = (s: SpriteBody, resolve: Resolve = NOTHING): string | null => {
  if (depthOf(s) === 1 && !s.stack) return "it has no slices";
  if (s.levels?.length) return "its levels are of this grid";
  const gone = missing(s, resolve);
  return gone && `its part ${gone.name} draws ${gone.use}, which is not in the folder`;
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

/** Where a block of `span` with its first cell at `p`, in a `box` cut `from`, has its first cell once
 *  the box is cut `to`. */
export function blockIn(from: Way, to: Way, box: Pick<Cut, "w" | "h" | "d">, p: Spot, span: Span) {
  const far = { slice: p.slice + span.deep - 1, x: p.x + span.w - 1, y: p.y + span.h - 1 };
  const [a, b] = [spotIn(from, to, box, p), spotIn(from, to, box, far)];
  return {
    slice: Math.min(a.slice, b.slice),
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
  };
}

/** The same block in the thing itself: voxels right of the box's left, down from its top and toward the
 *  front from its back, and its size. */
export function solidIn(way: Way, box: Pick<Cut, "w" | "h" | "d">, p: Spot, span: Span) {
  const { w, h, d } = cutOf(way, span.w, span.h, span.deep);
  const { slice, x, y } = blockIn(way, "back", box, p, span);
  return { x, y, z: box.d - slice - d, w, h, d };
}

/** What a flip mirrors along in the thing itself, by the way the grid it is of is cut. */
const ALONG: Record<Way, { h: "x" | "z"; v: "y" | "z"; d: "x" | "y" | "z" }> = {
  back: { h: "x", v: "y", d: "z" },
  down: { h: "x", v: "z", d: "y" },
  left: { h: "z", v: "y", d: "x" },
};

/** The same mirroring, of a grid cut `to`. */
export function flipIn(from: Way, to: Way, flip?: Flip): Flip | undefined {
  const by = mirrors(flip);
  const was = ALONG[from];
  const over = { x: false, y: false, z: false };
  for (const k of ["h", "v", "d"] as const) if (by[k]) over[was[k]] = true;
  const is = ALONG[to];
  return flipOf({ h: over[is.h], v: over[is.v], d: over[is.d] });
}
