import { mapGrids } from "./decals.ts";
import {
  blankFrame,
  cloneSprite,
  type Flip,
  type Part,
  type SpriteBody,
  TRANSPARENT,
} from "./format.ts";
import { getPixel, setPixels } from "./geometry.ts";
import { patch } from "./patch.ts";
import { gridAt } from "./slices.ts";

// Making parts: a blank one, a borrowed one, or one lifted out of what is
// already drawn. The last is how a subject usually becomes an assembly — a door
// is drawn into the body, because that is how you draw a car, and only then
// does it need to open; an airship is drawn whole so its shading reads as one
// hull, and only then cut into the pieces that fall.

/** `want`, or `want2`, `want3`… — the first name no sibling has. */
export function freePartName(parts: readonly Part[], want: string): string {
  const taken = new Set(parts.map((p) => p.name));
  if (!taken.has(want)) return want;
  for (let i = 2; ; i++) if (!taken.has(`${want}${i}`)) return `${want}${i}`;
}

export type NewPart = {
  name?: string;
  x?: number;
  y?: number;
  /** The slice it begins on. */
  z?: number;
  flip?: Flip;
  /** A blank grid this size — or `use` another sprite instead. */
  w?: number;
  h?: number;
  use?: string;
};

/**
 * A new part on `node`: a blank grid at (x, y) on a slice, or a reference to
 * another sprite. A blank one gets the parent's palette, copied in: a lamp on a car is
 * painted in the car's colours far more often than not. Copied rather than
 * inherited, so a cell's colour stays `variant?.[ch] ?? palette[ch]` on one
 * node — the rule the format rests on.
 */
export function addPart<T extends SpriteBody>(node: T, spec: NewPart): { node: T; name: string } {
  const parts = node.parts ?? [];
  const name = freePartName(parts, spec.name?.trim() || spec.use || "part");
  const at = {
    ...{ name, x: spec.x ?? 0, y: spec.y ?? 0 },
    ...(spec.z && { z: spec.z }),
    ...(spec.flip && { flip: spec.flip }),
  };
  const w = Math.max(1, spec.w ?? Math.min(8, node.w));
  const h = Math.max(1, spec.h ?? Math.min(8, node.h));
  const part: Part = spec.use
    ? { ...at, use: spec.use }
    : {
        ...at,
        w,
        h,
        palette: { ...node.palette },
        ...(node.materials ? { materials: { ...node.materials } } : {}),
        frames: [blankFrame(w, h)],
      };
  return { node: patch(node, { parts: [...parts, part] }), name };
}

type Cells = Iterable<readonly [number, number]>;

/** Which cells to lift: one set for every frame, or a set per frame — for a
 *  piece that moves, which is somewhere else in each. */
export type Pick = Cells | ((frame: number, rows: readonly string[]) => Cells);

/**
 * Lift cells of `node` out into a new part, placed where they were: every
 * frame comes along, cropped to one box round all of them, with whatever is
 * not one of that frame's cells left transparent, and the decals on those cells.
 * The part gets the parent's palette, variants and animations — the drawing and
 * its frames came from there, so the same runs play it. `cut` clears the cells from the parent —
 * a piece that is to fall away, or to move on its own, must not leave its
 * pixels behind; without it the parent keeps them, which is what trimming a
 * part afterwards wants. The cells are those on `slice`, which the part begins on.
 */
export function liftPart<T extends SpriteBody>(
  node: T,
  name: string,
  pick: Pick,
  opts: { cut?: boolean; slice?: number } = {},
): { node: T; name: string } | null {
  const slice = opts.slice ?? 0;
  const grid = gridAt(node, slice);
  if (!grid) return null;
  const fixed = typeof pick === "function" ? null : [...pick];
  const onGrid = ([x, y]: readonly [number, number]) =>
    x >= 0 && y >= 0 && x < node.w && y < node.h;
  const per = grid.frames.map((rows, f) =>
    [...(typeof pick === "function" ? pick(f, rows) : fixed!)].filter(onGrid),
  );
  const all = per.flat();
  if (!all.length) return null;
  const xs = all.map(([x]) => x);
  const ys = all.map(([, y]) => y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0 + 1;
  const h = Math.max(...ys) - y0 + 1;
  const inside = per.map((cells) => new Set(cells.map(([x, y]) => `${x},${y}`)));
  const { frames, decals } = mapGrids(
    { frames: grid.frames, ...(grid.decals && { decals: grid.decals }) },
    (all) =>
      all.map((f, i) =>
        Array.from({ length: h }, (_, y) =>
          Array.from({ length: w }, (_, x) =>
            inside[i].has(`${x0 + x},${y0 + y}`) ? getPixel(f, x0 + x, y0 + y) : TRANSPARENT,
          ).join(""),
        ),
      ),
  );
  const parts = node.parts ?? [];
  const key = freePartName(parts, name.trim() || "part");
  const copy = cloneSprite(node);
  const part: Part = {
    name: key,
    x: x0,
    y: y0,
    ...(slice && { z: slice }),
    w,
    h,
    palette: { ...node.palette },
    ...(copy.variants ? { variants: copy.variants } : {}),
    ...(copy.materials ? { materials: copy.materials } : {}),
    ...(copy.animations ? { animations: copy.animations } : {}),
    frames,
    ...(decals && { decals }),
  };
  const without = <G extends { frames: string[][]; decals?: SpriteBody["decals"] }>(g: G): G =>
    mapGrids(g, (all) => all.map((f, i) => setPixels(f, per[i], TRANSPARENT)));
  const left = !opts.cut
    ? node
    : slice
      ? patch(node, { slices: node.slices?.map((l, i) => (i === slice - 1 ? without(l) : l)) })
      : without(node);
  return { node: patch(left, { parts: [...parts, part] }), name: key };
}
