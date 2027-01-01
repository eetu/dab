import { type Cut, gridOf, type Spot, spotIn, wayOf } from "./cuts.ts";
import { mapGrids } from "./decals.ts";
import { depthOf, flipRows, type SpriteBody, type Way } from "./format.ts";
import { type Side } from "./mirror.ts";
import { patch } from "./patch.ts";
import { recutSlices } from "./slices.ts";

// A thing in depth drawn from any of its six sides: cut so the slice nearest the viewer is the
// grid and the rest go away from them. A file is cut one way and only from the front, the top or
// the right (`Way`), so this is for an editor to draw on and to turn back before it writes.

/** The way a thing is cut to be drawn from a side, and whether it is turned about first. */
const CUT: Record<Side, { way: Way; about: boolean }> = {
  front: { way: "back", about: false },
  back: { way: "back", about: true },
  top: { way: "down", about: false },
  bottom: { way: "down", about: true },
  right: { way: "left", about: false },
  left: { way: "left", about: true },
};

const FROM: Record<Way, Side> = { back: "front", down: "top", left: "right" };

/** The side a thing cut `way` is drawn from. */
export const sideOfWay = (way: Way): Side => FROM[way];

/** The side `s` is drawn from in its file. */
export const sideOf = (s: SpriteBody): Side => FROM[wayOf(s)];

/** Half a turn, so the side that was away from the viewer is toward them. Its slices' names go, as
 *  the grid in front has none to give or take. */
function turnedAbout<T extends SpriteBody>(s: T): T {
  const flip = wayOf(s) === "down" ? "v" : "h";
  const [front, ...rest] = [s, ...(s.slices ?? [])]
    .reverse()
    .map(({ frames, decals }) =>
      mapGrids({ frames, ...(decals && { decals }) }, (all) =>
        all.map((rows) => flipRows(rows, flip)),
      ),
    );
  return patch(s, { decals: undefined, ...front, slices: s.slices && rest });
}

/** `s`, drawn from `was` (its file's side unless said), as it is drawn from `side`: the same
 *  voxels. As it is with parts or levels, which lie on the grid they were drawn on
 *  (`uncuttable`). */
export function drawnFrom<T extends SpriteBody>(s: T, side: Side, was: Side = sideOf(s)): T {
  if (side === was || s.parts?.length || s.levels?.length) return s;
  const own = CUT[was].about ? turnedAbout(s) : s;
  const cut = recutSlices(own, CUT[side].way);
  return CUT[side].about ? turnedAbout(cut) : cut;
}

/** Whether what is drawn from `side` is turned about, so its grid is the last slice of its way. */
export const isAbout = (side: Side): boolean => CUT[side].about;

/** The way it is cut to be drawn from there. */
export const wayFrom = (side: Side): Way => CUT[side].way;

/** What `side` of the thing is called on a copy drawn from `from`, which half a turn swaps. */
export function sideSeen(side: Side, from: Side): Side {
  if (!CUT[from].about) return side;
  const swapped: Partial<Record<Side, Side>> =
    CUT[from].way === "down"
      ? { top: "bottom", bottom: "top", front: "back", back: "front" }
      : { left: "right", right: "left", front: "back", back: "front" };
  return swapped[side] ?? side;
}

/** Slice `n` of `s` drawn from `side`, as its way counts it, and back. */
export const sliceFrom = (s: SpriteBody, side: Side, n: number): number =>
  CUT[side].about ? depthOf(s) - 1 - n : n;

/** Where the voxel at `p`, of a `box` drawn from `was`, is once the box is drawn from `side`. */
export function spotFrom(was: Side, side: Side, box: Pick<Cut, "w" | "h" | "d">, p: Spot): Spot {
  if (was === side) return p;
  const about = (from: Side, { slice, x, y }: Spot): Spot => {
    const { way, about: is } = CUT[from];
    if (!is) return { slice, x, y };
    const { w, h, deep } = gridOf(way, box);
    return way === "down"
      ? { slice: deep - 1 - slice, x, y: h - 1 - y }
      : { slice: deep - 1 - slice, x: w - 1 - x, y };
  };
  return about(side, spotIn(CUT[was].way, CUT[side].way, box, about(was, p)));
}
