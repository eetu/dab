// The 3D view's picture: a sprite's voxels (`voxelsOf`, its frames as slices back to front) seen
// from any side, square on, with no perspective. Each pixel is a ray into the grid, stopped by
// the first voxel it meets; that voxel's face is lit by a light over the viewer's left
// shoulder, so a top, a side and a front read apart in one colour. One ray a pixel, so the
// edges stay hard, as the art's own.

import type { Voxels, Way } from "dab-core";

/** Where the view is looking from: turned about the subject's height (yaw, its right side
 *  coming toward you) and raised over it (pitch), radians. 0, 0 is square in front. */
export type Orbit = { yaw: number; pitch: number };

/** The pixels a voxel at which any turn of `v` fits `room` pixels: whole ones, where there is
 *  room for one, so a voxel's edges stay even. */
export const fitOf = (v: Voxels, room: number): number => {
  const raw = room / Math.max(1, Math.ceil(Math.hypot(v.w, v.h, v.d)));
  return raw >= 1 ? Math.floor(raw) : raw;
};

/** The light, toward it: up, left and toward the viewer of the unturned subject. */
const LIGHT = (() => {
  const [x, y, z] = [-0.45, 0.75, 0.5];
  const n = Math.hypot(x, y, z);
  return [x / n, y / n, z / n];
})();
/** How lit a face turned from the light is, and one facing it. */
const SHADOW = 0.55;
const SUN = 1;
/** How lit what is seen past a cut is, of what it would be. */
const PAST = 0.75;

type Vec = readonly [number, number, number];

/** How closely it is looked at: `zoom` times the size it fits at, with `at` in the middle of the
 *  picture, in voxels from the subject's own middle (x right, y up, z toward the viewer of the
 *  unturned subject). */
export type Look = { zoom: number; at: Vec };

export const WHOLE: Look = { zoom: 1, at: [0, 0, 0] };

/** A cut across the subject, seen without the half toward the viewer. `at` is the first layer
 *  left, counted from the `face` as its slices are when it is drawn from there. */
export type Section = { face: Way; at: number };

type Size = Pick<Voxels, "w" | "h" | "d">;

const AXIS: Record<Way, 0 | 1 | 2> = { left: 0, down: 1, back: 2 };

/** How many layers a cut from `face` has to go through. */
export const layersOf = (v: Voxels, face: Way): number => [v.w, v.h, v.d][AXIS[face]];

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Toward the viewer, the view's right and its up, in the subject's frame. */
export const axesOf = ({ yaw, pitch }: Orbit): { e: Vec; r: Vec; u: Vec } => {
  const e: Vec = [
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(yaw) * Math.cos(pitch),
  ];
  const r: Vec = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const u: Vec = [e[1] * r[2] - e[2] * r[1], e[2] * r[0] - e[0] * r[2], e[0] * r[1] - e[1] * r[0]];
  return { e, r, u };
};

/** `at` moved `dx` voxels to the view's right and `dy` up, no farther than the subject reaches. */
export function moved(v: Voxels, orbit: Orbit, at: Vec, dx: number, dy: number): Vec {
  const { r, u } = axesOf(orbit);
  const along = (axis: Vec, by: number) => {
    const reach = (v.w * Math.abs(axis[0]) + v.h * Math.abs(axis[1]) + v.d * Math.abs(axis[2])) / 2;
    const now = dot(at, axis);
    return clamp(now + by, -reach, reach) - now;
  };
  const [x, y] = [along(r, dx), along(u, dy)];
  return [at[0] + r[0] * x + u[0] * y, at[1] + r[1] * x + u[1] * y, at[2] + r[2] * x + u[2] * y];
}

/** `look` zoomed by `factor`, up to `most`, keeping what is `dx` voxels right and `dy` up of the
 *  picture's middle where it is. On the way out the middle goes back to the subject's own, so it
 *  is whole again, and in place, at 1. */
export function zoomed(
  v: Voxels,
  orbit: Orbit,
  look: Look,
  factor: number,
  most: number,
  dx: number,
  dy: number,
): Look {
  const zoom = clamp(look.zoom * factor, 1, Math.max(1, most));
  if (zoom === 1) return WHOLE;
  const kept = 1 - look.zoom / zoom;
  const at = moved(v, orbit, look.at, dx * kept, dy * kept);
  const back = zoom < look.zoom ? (1 - 1 / zoom) / (1 - 1 / look.zoom) : 1;
  return { zoom, at: [at[0] * back, at[1] * back, at[2] * back] };
}

/** What `section` leaves of the grid's box, from `lo` to `hi`, for a viewer looking along `dir`:
 *  cut `across` an axis (-1 for none), with the plane at `plane` on it. */
function leftBy(v: Size, dir: readonly number[], section?: Section | null) {
  const lo = [0, 0, 0];
  const hi = [v.w, v.h, v.d];
  if (!section) return { lo, hi, across: -1, plane: 0 };
  const across = AXIS[section.face];
  // Rows are counted from the top as the face's layers are; the front and the right side are the
  // far ends of theirs.
  const down = section.face === "down";
  const layer = down ? section.at : hi[across] - 1 - section.at;
  const near = dir[across] > 0 || (!dir[across] && down);
  const plane = near ? layer : layer + 1;
  (near ? lo : hi)[across] = plane;
  return { lo, hi, across, plane };
}

/** Where a cut from `face` goes on the picture as it is moved a layer on: voxels right and down.
 *  Next to nothing, looked at straight on. */
export function stepOf(orbit: Orbit, face: Way): [number, number] {
  const { r, u } = axesOf(orbit);
  return [-r[AXIS[face]], u[AXIS[face]]];
}

/** From a viewer at `e`, the way a ray goes through the grid's own cells: x across, y down the
 *  rows, z from the back slice. */
const alongOf = (e: Vec): Vec => [-e[0], e[1], -e[2]];

/** How a grid lies on the picture, as the six of a CSS `matrix()`: from its cells to voxels right
 *  and down of the picture's middle. */
export type Lay = { a: number; b: number; c: number; d: number; e: number; f: number };

/** The grid as drawn from `square`, laid on the plane `v` is cut in. */
export function gridOn(v: Size, orbit: Orbit, square: Orbit, section: Section): Lay {
  const to = axesOf(orbit);
  const grid = axesOf(square);
  const { across, plane } = leftBy(v, alongOf(to.e), section);
  const size: Vec = [v.w, v.h, v.d];
  const reach = (axis: Vec) => axis.reduce((sum, a, i) => sum + Math.abs(a) * size[i], 0) / 2;
  // Its corner, from the middle of the plane.
  const [x, y] = [reach(grid.r), reach(grid.u)];
  const mid = across === 1 ? size[1] / 2 - plane : plane - size[across] / 2;
  const o = grid.r.map((r, i) => (i === across ? mid : 0) - r * x + grid.u[i] * y);
  const corner: Vec = [o[0], o[1], o[2]];
  return {
    a: dot(grid.r, to.r),
    b: -dot(grid.r, to.u),
    c: -dot(grid.u, to.r),
    d: dot(grid.u, to.u),
    e: dot(corner, to.r),
    f: -dot(corner, to.u),
  };
}

/** How much of itself a grid laid so shows: 1 square on, 0 edge on. */
export const shows = ({ a, b, c, d }: Lay): number => Math.abs(a * d - b * c);

/** The spot of the grid at `x`, `y` on the picture, in cells. */
export function spotOn({ a, b, c, d, e, f }: Lay, x: number, y: number): [number, number] {
  const k = a * d - b * c;
  return [(d * (x - e) - c * (y - f)) / k, (a * (y - f) - b * (x - e)) / k];
}

/** The corners of the plane `v` is cut in, a voxel outside it all round, in voxels right and
 *  down of `at`. Nothing left of the subject is ever before it. */
export function planeOf(v: Size, orbit: Orbit, at: Vec, section: Section): [number, number][] {
  const { across, plane } = leftBy(v, alongOf(axesOf(orbit).e), section);
  return sheetOf(v, orbit, at, across, plane);
}

/** The same for the plane `plane` cells along the axis `across` (x, y down, z from the back). */
export function sheetOf(
  v: Size,
  orbit: Orbit,
  at: Vec,
  across: number,
  plane: number,
): [number, number][] {
  const { r, u } = axesOf(orbit);
  const size = [v.w, v.h, v.d];
  const [a, b] = [0, 1, 2].filter((axis) => axis !== across);
  return [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ].map(([i, j]) => {
    const p = [plane, plane, plane];
    p[a] = i ? size[a] + 1 : -1;
    p[b] = j ? size[b] + 1 : -1;
    const from: Vec = [p[0] - v.w / 2 - at[0], v.h / 2 - p[1] - at[1], p[2] - v.d / 2 - at[2]];
    return [dot(from, r), -dot(from, u)];
  });
}

/** What a ray met: how far along it, and which way the face it came in by looks (an axis, and
 *  the ray's sign along it), and whether that is where the subject is cut. */
type Met = { t: number; axis: number; sign: number; cut: boolean };

/** Rays into `v` from `orbit`: for one `sx` voxels right and `sy` up of the subject's middle, the
 *  first voxel's word, or 0, and in `met` how it was met. */
function raysInto(v: Voxels, orbit: Orbit, section?: Section | null) {
  const { e, r, u } = axesOf(orbit);
  const dir = alongOf(e);
  const far = Math.hypot(v.w, v.h, v.d);
  const { lo, hi, across } = leftBy(v, dir, section);
  const step = dir.map((c) => (c > 0 ? 1 : c < 0 ? -1 : 0));
  const reach = dir.map((c) => (c ? Math.abs(1 / c) : Number.POSITIVE_INFINITY));
  const o = [0, 0, 0];
  const cell = [0, 0, 0];
  const next = [0, 0, 0];
  const met: Met = { t: 0, axis: 0, sign: 0, cut: false };
  const cast = (sx: number, sy: number): number => {
    // Its start, out past the subject toward the viewer, in grid cells.
    o[0] = v.w / 2 + e[0] * far + r[0] * sx + u[0] * sy;
    o[1] = v.h / 2 - (e[1] * far + r[1] * sx + u[1] * sy);
    o[2] = v.d / 2 + e[2] * far + r[2] * sx + u[2] * sy;
    // Into the grid's box: the latest of the three entries, the earliest of the exits.
    let enter = Number.NEGATIVE_INFINITY;
    let leave = Number.POSITIVE_INFINITY;
    let axis = 0;
    for (let a = 0; a < 3; a++) {
      if (!dir[a]) {
        if (o[a] < lo[a] || o[a] >= hi[a]) return 0;
        continue;
      }
      const t0 = (lo[a] - o[a]) / dir[a];
      const t1 = (hi[a] - o[a]) / dir[a];
      if (Math.min(t0, t1) > enter) {
        enter = Math.min(t0, t1);
        axis = a;
      }
      leave = Math.min(leave, Math.max(t0, t1));
    }
    if (!(enter < leave)) return 0;
    // Cell by cell along it (Amanatides & Woo), from where it comes in.
    for (let a = 0; a < 3; a++) {
      const p = o[a] + dir[a] * (enter + 1e-7);
      const c = clamp(Math.floor(p), lo[a], hi[a] - 1);
      cell[a] = c;
      next[a] = step[a]
        ? enter + ((step[a] > 0 ? c + 1 : c) - p) / dir[a]
        : Number.POSITIVE_INFINITY;
    }
    let t = enter;
    for (;;) {
      const word = v.px[(cell[2] * v.h + cell[1]) * v.w + cell[0]];
      if (word >>> 24) {
        met.t = t;
        met.axis = axis;
        met.sign = step[axis];
        met.cut = t === enter && axis === across;
        return word;
      }
      axis = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
      t = next[axis];
      if (t > leave) return 0;
      cell[axis] += step[axis];
      next[axis] += reach[axis];
      if (cell[axis] < lo[axis] || cell[axis] >= hi[axis]) return 0;
    }
  };
  return { cast, met, far, e };
}

/** The point of the subject's surface seen where `at` is, to turn about: `at` itself where
 *  nothing is. */
export function surfaceAt(v: Voxels, orbit: Orbit, at: Vec, section?: Section | null): Vec {
  if (!v.w || !v.h || !v.d) return at;
  const { r, u } = axesOf(orbit);
  const { cast, met, far, e } = raysInto(v, orbit, section);
  if (!cast(dot(at, r), dot(at, u))) return at;
  const by = far - met.t - dot(at, e);
  return [at[0] + e[0] * by, at[1] + e[1] * by, at[2] + e[2] * by];
}

/** `v` from `orbit`, `side` pixels square at `scale` pixels a voxel, `at` in its middle; what no
 *  voxel covers is clear. Cut by `section`, the cut itself is in the art's own colours and what is
 *  seen past it darker, so what is solid there reads apart from what lies behind. `light` is how
 *  much of the lighting shows, none of it leaving each voxel's own colour. */
export function renderVoxels(
  v: Voxels,
  orbit: Orbit,
  side: number,
  scale: number,
  at: Vec = WHOLE.at,
  section?: Section | null,
  light = 1,
): ImageData {
  const out = new ImageData(side, side);
  if (!v.w || !v.h || !v.d) return out;
  const { r, u } = axesOf(orbit);
  const [cx, cy] = [dot(at, r), dot(at, u)];
  const { cast, met } = raysInto(v, orbit, section);
  const past = section ? PAST : SUN;
  for (let py = 0; py < side; py++)
    for (let px = 0; px < side; px++) {
      const word = cast(cx + (px + 0.5 - side / 2) / scale, cy + (side / 2 - py - 0.5) / scale);
      if (!word) continue;
      // The face looks back along the ray; rows run down, the light's y up.
      const lit = Math.max(0, (met.axis === 1 ? met.sign : -met.sign) * LIGHT[met.axis]);
      const shaded = SUN - (SUN - SHADOW) * (1 - lit) * light;
      const k = met.cut ? SUN : shaded * past;
      const i = 4 * (py * side + px);
      out.data[i] = (word & 255) * k;
      out.data[i + 1] = ((word >>> 8) & 255) * k;
      out.data[i + 2] = ((word >>> 16) & 255) * k;
      out.data[i + 3] = 255;
    }
  return out;
}
