import { type Spot, wayOf } from "./cuts.ts";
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

/** Two halves of a thing, each to be the other's mirror image; as a side, its own however its
 *  slices are cut. */
export type Halves = "left-right" | "top-bottom" | "front-back";
export const HALVES: readonly Halves[] = ["left-right", "top-bottom", "front-back"];

const firstOf = (halves: Halves) => halves.split("-")[0] as Side;

/** The halves `s` has: a flat sprite has no front and back. */
export const halvesOf = (s: SpriteBody): Halves[] =>
  HALVES.filter((halves) => longOf(s, firstOf(halves)) > 1);

/** What is turned over on the way from a cell to a mirror image of it. */
export type MirrorImage = Record<"col" | "row" | "slice", boolean>;

/** The mirror images a cell has when each of `over` is mirrored: one of them gives one, two give
 *  three. */
export function imagesOver(s: SpriteBody, over: readonly Halves[]): MirrorImage[] {
  const lies = LIES[wayOf(s)];
  return halvesOf(s)
    .filter((halves) => over.includes(halves))
    .reduce<MirrorImage[]>(
      (all, halves) =>
        all.flatMap((image) => [image, { ...image, [lies[firstOf(halves)][0]]: true }]),
      [{ col: false, row: false, slice: false }],
    )
    .slice(1);
}

/** Where that image of a cell is. */
export const imageOf = (s: SpriteBody, image: MirrorImage, at: Spot): Spot => ({
  slice: image.slice ? depthOf(s) - 1 - at.slice : at.slice,
  x: image.col ? s.w - 1 - at.x : at.x,
  y: image.row ? s.h - 1 - at.y : at.y,
});

/**
 * What is in `cells` of a frame drawn onto their mirror images too, so an edit to one half is one
 * to the other. An image that is itself among `cells` stays as it was drawn, and one that `onto`
 * says no to, by where it is and what is there, stays as it is.
 */
export function mirrorCells<T extends SpriteBody>(
  s: T,
  over: readonly Halves[],
  frame: number,
  cells: Iterable<Spot>,
  onto: (at: Spot, ch: string) => boolean = () => true,
): { body: T; changed: Spot[] } {
  const images = imagesOver(s, over);
  const grids = gridsOf(s);
  const key = ({ slice, x, y }: Spot) => (slice * s.h + y) * s.w + x;
  const own = new Map<number, Spot>();
  for (const c of cells) if (grids[c.slice]?.[frame]?.[c.y]?.[c.x]) own.set(key(c), c);
  const drawn: Drawn = grids.map((slice) => slice.map(() => new Map()));
  const changed: Spot[] = [];
  for (const c of own.values()) {
    const ch = grids[c.slice][frame][c.y][c.x];
    for (const image of images) {
      const at = imageOf(s, image, c);
      const there = grids[at.slice][frame][at.y][at.x];
      if (there === ch || own.has(key(at)) || !onto(at, there)) continue;
      put(drawn[at.slice][frame], ch, at.x, at.y);
      changed.push(at);
    }
  }
  return { body: changed.length ? drawnOn(s, drawn) : s, changed };
}

/** The cells of the first half that are not what their mirror image in the other is. */
export function unlike(s: SpriteBody, halves: Halves, frame = 0): Spot[] {
  const [axis, first] = LIES[wayOf(s)][firstOf(halves)];
  const middle = (longOf(s, firstOf(halves)) - 1) / 2;
  const image = { col: false, row: false, slice: false, [axis]: true };
  const grids = gridsOf(s);
  const out: Spot[] = [];
  grids.forEach(({ [frame]: rows }, slice) => {
    if (!rows || (axis === "slice" && (first ? slice >= middle : slice <= middle))) return;
    for (let y = 0; y < s.h; y++) {
      for (let x = 0; x < s.w; x++) {
        const i = { col: x, row: y, slice }[axis];
        if (first ? i >= middle : i <= middle) continue;
        const at = imageOf(s, image, { slice, x, y });
        if (rows[y][x] !== grids[at.slice][frame][at.y][at.x]) out.push({ slice, x, y });
      }
    }
  });
  return out;
}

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
  const drawn: Drawn = grids.map((slice) => slice.map(() => new Map()));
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
          put(drawn[tn][f], ch, tx, ty);
          done.changed++;
          if (there !== TRANSPARENT) done.over++;
        }
      }
    }),
  );
  return { body: done.changed ? drawnOn(s, drawn) : s, ...done };
}

const gridsOf = (s: SpriteBody): string[][][] => [
  s.frames,
  ...(s.slices ?? []).map((l) => l.frames),
];

/** By slice and frame: the cells to draw, by what is drawn there. */
type Drawn = Map<string, [number, number][]>[][];

const put = (cells: Drawn[number][number], ch: string, x: number, y: number) => {
  const of = cells.get(ch);
  if (of) of.push([x, y]);
  else cells.set(ch, [[x, y]]);
};

function drawnOn<T extends SpriteBody>(s: T, drawn: Drawn): T {
  const next = gridsOf(s).map((slice, n) =>
    slice.map((rows, f) =>
      [...drawn[n][f]].reduce((r, [ch, cells]) => setPixels(r, cells, ch), rows),
    ),
  );
  const slices = s.slices?.map((l, i) => ({ ...l, frames: next[i + 1] }));
  return patch(s, { frames: next[0], ...(slices && { slices }) });
}
