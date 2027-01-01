// A sprite read as a thing in three dimensions, a pixel to a voxel: its own grid and its slices,
// going back from it, down or left (`Way`), and its parts where they stand in it. A standing tyre is its sidewall in front and three
// slices behind; a duck, its head's top and the floors under it. Whichever way they go, the
// voxels come out the right way up, so what reads them need not know how they were drawn. This
// is what a game takes for a model and what the editor's 3D panel shows, at a frame: a frame is
// still a moment, and every slice moves with it. Each voxel is made of what its character is
// (`SpriteBody.materials`), for a game that burns or sinks a thing by it.

import { cutOf, solidIn, wayOf } from "./cuts.ts";
import { rowsIn } from "./decals.ts";
import { depthOf, flipRows, mirrors, type SpriteBody, TRANSPARENT, type Way } from "./format.ts";
import { type LayerView, overWord, type Standing, standing, wordOf } from "./read.ts";
import { gridAt } from "./slices.ts";
import { solidBox } from "./tree.ts";

/** The voxels: `w` across, `h` high, `d` deep, each a packed word as `pixels` gives one (0 empty),
 *  across a row, rows down, then from the back (`z` 0) to the front (`d - 1`); and what each is
 *  made of, in the same order: an index into `materials` plus one, 0 for nothing named. */
export type Voxels = {
  w: number;
  h: number;
  d: number;
  px: Uint32Array;
  made?: Uint8Array;
  materials?: readonly string[];
};

/** How a thing in depth is looked at: in which colours, at which frame. */
export type SolidView = Omit<LayerView, "flip"> & { variant?: string | null; frame?: number };

/** One body of an assembly in depth, apart from the rest: the subject's own (`path` []) or a part's, the
 *  right way up, mirrored as it is placed, at the frame it shows. */
export type Solid = {
  path: string[];
  voxels: Voxels;
  /** Its left, top, back voxel, from the subject's own left, its top and its back: what the subject's own
   *  grid and slices fill begins at 0, 0, 0, and a part may lie outside that. */
  x: number;
  y: number;
  z: number;
};

/** A body cut `way`, as it stands, in `variant`. `names` has the materials met so far, and takes in the
 *  new ones. */
function solidOf(
  { body, frame, flip }: Standing,
  way: Way,
  names: string[],
  variant?: string | null,
) {
  const deep = depthOf(body);
  const cut = cutOf(way, body.w, body.h, deep);
  const { w, h, d } = cut;
  const px = new Uint32Array(w * h * d);
  const made = new Uint8Array(px.length);
  const words = new Map<string, number>();
  const over = (variant && body.variants?.[variant]) || {};
  for (const [ch, hex] of Object.entries({ ...body.palette, ...over })) words.set(ch, wordOf(hex));
  const kinds = new Map<string, number>();
  const kindOf = (ch: string) => {
    let k = kinds.get(ch);
    if (k === undefined) {
      const name = body.materials?.[ch];
      k = name ? names.indexOf(name) + 1 || names.push(name) : 0;
      kinds.set(ch, k);
    }
    return k;
  };
  for (let n = 0; n < deep; n++) {
    const grid = gridAt(body, mirrors(flip).d ? deep - 1 - n : n) as SpriteBody;
    flipRows(rowsIn(grid, frame, variant), flip).forEach((row, y) => {
      const at = cut.base + n * cut.slice + y * cut.row;
      for (let x = 0; x < row.length && x < body.w; x++) {
        const ch = row[x];
        if (ch === TRANSPARENT) continue;
        px[at + x * cut.col] = words.get(ch) ?? 0;
        made[at + x * cut.col] = kindOf(ch);
      }
    });
  }
  return { w, h, d, px, made, materials: names };
}

/** What `node` is put together of in depth, each body apart and in drawing order: for a game that moves,
 *  hides or breaks its parts. */
export function solidsOf(node: SpriteBody, view: SolidView = {}): Solid[] {
  const way = wayOf(node);
  const box = cutOf(way, node.w, node.h, depthOf(node));
  const names: string[] = [];
  return standing(node, view.frame ?? 0, view).map((it) => {
    const span = { w: it.body.w, h: it.body.h, deep: depthOf(it.body) };
    const { x, y, z } = solidIn(way, box, { slice: it.z, x: it.x, y: it.y }, span);
    return { path: it.path, x, y, z, voxels: solidOf(it, way, names, view.variant) };
  });
}

/** `node` at `frame` as one thing in depth, its parts in it. `x`, `y` and `z` are where the subject's own
 *  first voxel is in that, as parts may reach past it. Where two have a voxel, the one drawn later does. */
export function voxelsOf(
  node: SpriteBody,
  view: SolidView = {},
): Voxels & { x: number; y: number; z: number } {
  const solids = solidsOf(node, view);
  const { x, y, z, w, h, d } = solidBox(node, view.resolve);
  const px = new Uint32Array(w * h * d);
  const made = new Uint8Array(px.length);
  for (const { voxels: v, ...at } of solids) {
    let i = 0;
    for (let k = 0; k < v.d; k++) {
      for (let j = 0; j < v.h; j++) {
        let to = ((at.z - z + k) * h + at.y - y + j) * w + at.x - x;
        for (let n = 0; n < v.w; n++, i++, to++) {
          if (!v.px[i]) continue;
          px[to] = overWord(px[to], v.px[i]);
          made[to] = v.made?.[i] ?? 0;
        }
      }
    }
  }
  const materials = solids[0]?.voxels.materials ?? [];
  return { w, h, d, px, made, materials, x: 0 - x, y: 0 - y, z: 0 - z };
}

/** What the voxel at (x, y, z) is made of, by name; null where nothing is named or none lies. */
export const materialAt = (v: Voxels, x: number, y: number, z: number): string | null => {
  if (x < 0 || y < 0 || z < 0 || x >= v.w || y >= v.h || z >= v.d) return null;
  const k = v.made?.[(z * v.h + y) * v.w + x] ?? 0;
  return k ? (v.materials?.[k - 1] ?? null) : null;
};

/** The word at (x, y, z), 0 outside. */
export const voxelAt = (v: Voxels, x: number, y: number, z: number): number =>
  x < 0 || y < 0 || z < 0 || x >= v.w || y >= v.h || z >= v.d ? 0 : v.px[(z * v.h + y) * v.w + x];
