import { wayOf } from "./cuts.ts";
import { depthOf, type Flip, flipRows, type SpriteBody, TRANSPARENT, type Way } from "./format.ts";
import { setPixels } from "./geometry.ts";
import { patch } from "./patch.ts";
import { recutSlices } from "./slices.ts";

// Left for right: a node turned over whole, and one side of it made the mirror image of the
// other, for a thing drawn on one side only. A sprite's slices go with it, since they are the
// same thing further back; parts do not, being placed over the grid and not drawn in it.

/** `s` turned over, in `frames` (all of them unless given). */
export function flipBody<T extends SpriteBody>(s: T, flip: Flip, frames?: readonly number[]): T {
  const turned = (all: string[][]) =>
    all.map((rows, f) => (!frames || frames.includes(f) ? flipRows(rows, flip) : rows));
  const slices = s.slices?.map((l) => ({ ...l, frames: turned(l.frames) }));
  return patch(s, { frames: turned(s.frames), ...(slices && { slices }) });
}

/** A side of the thing as it stands, however its slices are cut. */
export type Side = "left" | "right" | "top" | "bottom" | "front" | "back";
export const SIDES: readonly Side[] = ["left", "right", "top", "bottom", "front", "back"];

export const opposite = (side: Side): Side =>
  SIDES[SIDES.indexOf(side) + (SIDES.indexOf(side) % 2 ? -1 : 1)];

/** Where each side is by the way the slices go: along the columns, the rows or the slices, and
 *  whether at their start. */
const LIES: Record<Way, Record<Side, readonly ["col" | "row" | "slice", boolean]>> = {
  back: {
    left: ["col", true],
    right: ["col", false],
    top: ["row", true],
    bottom: ["row", false],
    front: ["slice", true],
    back: ["slice", false],
  },
  down: {
    left: ["col", true],
    right: ["col", false],
    top: ["slice", true],
    bottom: ["slice", false],
    front: ["row", false],
    back: ["row", true],
  },
  left: {
    left: ["slice", false],
    right: ["slice", true],
    top: ["row", true],
    bottom: ["row", false],
    front: ["col", true],
    back: ["col", false],
  },
};

const longOf = (s: SpriteBody, side: Side): number =>
  ({ col: s.w, row: s.h, slice: depthOf(s) })[LIES[wayOf(s)][side][0]];

/** The sides `s` has two of: a flat sprite has no front half. */
export const sidesOf = (s: SpriteBody): Side[] => SIDES.filter((side) => longOf(s, side) > 1);

export type MirrorOptions = {
  /** The middle, as a column, row or slice; between two of them, a half. The grid's own unless
   *  given. */
  at?: number;
  frames?: readonly number[];
  /** Which cells of `from` to mirror, by where they are drawn; slice 0 is the grid. */
  only?: (x: number, y: number, slice: number, frame: number) => boolean;
  /** `s` as it was: only what `from` has had drawn since goes over. */
  since?: SpriteBody;
};

export type Mirrored<T> = {
  body: T;
  changed: number;
  /** Of those, how many had something else drawn there. */
  over: number;
  /** Cells whose mirror image is off the grid. */
  off: number;
  /** Cells only the other side has had drawn `since`, left as they are. */
  kept: number;
};

/** The half of `s` toward `from` drawn over the other one, as its mirror image. */
export function mirrorSide<T extends SpriteBody>(
  s: T,
  from: Side,
  { at, frames, only, since }: MirrorOptions = {},
): Mirrored<T> {
  const [axis, first] = LIES[wayOf(s)][from];
  const long = longOf(s, from);
  const middle = at ?? (long - 1) / 2;
  const was = since && gridsOf(wayOf(since) === wayOf(s) ? since : recutSlices(since, wayOf(s)));
  const grids = gridsOf(s);
  const done = { changed: 0, over: 0, off: 0, kept: 0 };
  /** By slice and frame: the cells to draw, by what is drawn there. */
  const drawn = grids.map((l) => l.map(() => new Map<string, [number, number][]>()));
  grids.forEach((slice, n) =>
    slice.forEach((rows, f) => {
      if (frames && !frames.includes(f)) return;
      for (let y = 0; y < s.h; y++) {
        for (let x = 0; x < s.w; x++) {
          const i = { col: x, row: y, slice: n }[axis];
          if (first ? i >= middle : i <= middle) continue;
          if (only && !only(x, y, n, f)) continue;
          const j = 2 * middle - i;
          const ch = rows[y][x];
          if (j < 0 || j >= long) {
            if (ch !== TRANSPARENT) done.off++;
            continue;
          }
          const [tx, ty, tn] = [
            axis === "col" ? j : x,
            axis === "row" ? j : y,
            axis === "slice" ? j : n,
          ];
          const there = grids[tn][f][ty][tx];
          if (ch === there) continue;
          if (was && was[n]?.[f]?.[y]?.[x] === ch) {
            if (was[tn]?.[f]?.[ty]?.[tx] !== there) done.kept++;
            continue;
          }
          const cells = drawn[tn][f];
          if (!cells.has(ch)) cells.set(ch, []);
          cells.get(ch)!.push([tx, ty]);
          done.changed++;
          if (there !== TRANSPARENT) done.over++;
        }
      }
    }),
  );
  if (!done.changed) return { body: s, ...done };
  const next = grids.map((slice, n) =>
    slice.map((rows, f) =>
      [...drawn[n][f]].reduce((r, [ch, cells]) => setPixels(r, cells, ch), rows),
    ),
  );
  const slices = s.slices?.map((l, i) => ({ ...l, frames: next[i + 1] }));
  return { body: patch(s, { frames: next[0], ...(slices && { slices }) }), ...done };
}

const gridsOf = (s: SpriteBody): string[][][] => [
  s.frames,
  ...(s.slices ?? []).map((l) => l.frames),
];
