// The 3D view's picture: a sprite's voxels (`voxelsOf`, its frames as slices back to front) seen
// from any side, square on, with no perspective. A voxel's face is lit by a light over the viewer's
// left shoulder, so a top, a side and a front read apart in one colour. A pixel is all one face's
// or another's, so the edges stay hard, as the art's own.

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

/** Cells of the grid drawn from one side and slices of it, each from the first to past the last. */
export type Block = { x: [number, number]; y: [number, number]; slices: [number, number] };

/** The edges of a block of the grid that `size` is drawn as from `square`, in voxels right and down of
 *  `at`: those on a side of it that faces the viewer, and those behind it. */
export function edgesOf(
  size: Size,
  orbit: Orbit,
  at: Vec,
  square: Orbit,
  block: Block,
): { before: [number, number][][]; behind: [number, number][][] } {
  const to = axesOf(orbit);
  const grid = axesOf(square);
  // Out of the block's right, its top and its front; and how far each is from the subject's middle.
  const out = [grid.r, grid.u, grid.e];
  const reach = [
    block.x.map((x) => x - size.w / 2),
    [size.h / 2 - block.y[1], size.h / 2 - block.y[0]],
    [size.d / 2 - block.slices[1], size.d / 2 - block.slices[0]],
  ];
  const spot = (ends: number[]): [number, number] => {
    const p = [0, 1, 2].map((i) =>
      out.reduce((sum, axis, k) => sum + axis[i] * reach[k][ends[k]], 0),
    );
    const from: Vec = [p[0] - at[0], p[1] - at[1], p[2] - at[2]];
    return [dot(from, to.r), -dot(from, to.u)];
  };
  const faces = (axis: number, end: number) => dot(out[axis], to.e) * (end ? 1 : -1) > 1e-6;
  const edges = { before: [] as [number, number][][], behind: [] as [number, number][][] };
  for (const axis of [0, 1, 2]) {
    const [a, b] = [0, 1, 2].filter((k) => k !== axis);
    for (const [i, j] of [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ]) {
      const ends = (end: number) => [0, 1, 2].map((k) => (k === axis ? end : k === a ? i : j));
      edges[faces(a, i) || faces(b, j) ? "before" : "behind"].push([spot(ends(0)), spot(ends(1))]);
    }
  }
  return edges;
}

/** The point of the subject's surface seen where `at` is, to turn about: `at` itself where
 *  nothing is. */
export function surfaceAt(v: Voxels, orbit: Orbit, at: Vec, section?: Section | null): Vec {
  const { e } = axesOf(orbit);
  const dir = alongOf(e);
  const { lo, hi } = leftBy(v, dir, section);
  // A ray from `at` out past the subject toward the viewer, in grid cells, and back into the grid's
  // box: the latest of the three entries, the earliest of the exits.
  const far = Math.hypot(v.w, v.h, v.d) + Math.hypot(...at);
  const o = [
    v.w / 2 + at[0] + e[0] * far,
    v.h / 2 - at[1] - e[1] * far,
    v.d / 2 + at[2] + e[2] * far,
  ];
  let enter = Number.NEGATIVE_INFINITY;
  let leave = Number.POSITIVE_INFINITY;
  for (let a = 0; a < 3; a++) {
    if (!dir[a]) {
      if (o[a] < lo[a] || o[a] >= hi[a]) return at;
      continue;
    }
    const ends = [(lo[a] - o[a]) / dir[a], (hi[a] - o[a]) / dir[a]];
    enter = Math.max(enter, Math.min(...ends));
    leave = Math.min(leave, Math.max(...ends));
  }
  if (!(enter < leave)) return at;
  // Cell by cell along it (Amanatides & Woo), from where it comes in.
  const cell = o.map((from, a) =>
    clamp(Math.floor(from + dir[a] * (enter + 1e-7)), lo[a], hi[a] - 1),
  );
  const next = cell.map((c, a) =>
    dir[a] ? ((dir[a] > 0 ? c + 1 : c) - o[a]) / dir[a] : Number.POSITIVE_INFINITY,
  );
  let t = enter;
  while (t <= leave && cell.every((c, a) => c >= lo[a] && c < hi[a])) {
    if (v.px[(cell[2] * v.h + cell[1]) * v.w + cell[0]] >>> 24) {
      const by = far - t;
      return [at[0] + e[0] * by, at[1] + e[1] * by, at[2] + e[2] * by];
    }
    const axis = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
    t = next[axis];
    cell[axis] += Math.sign(dir[axis]);
    next[axis] += Math.abs(1 / dir[axis]);
  }
  return at;
}

/** A face of a cell as it lies on the picture, the same for every cell from one way of looking: the
 *  rows it takes below its corner (`top` to `foot`), and what it has of each, between two pairs of
 *  opposite edges. An edge goes `lean` right a row down, and the one opposite it is from `from` to
 *  `to` along. */
type Face = {
  /** From a cell's own corner to the face's. */
  x: number;
  y: number;
  top: number;
  foot: number;
  edges: readonly [Edge, Edge];
  /** What each value of a colour channel comes out as, lit. */
  lit: Uint8ClampedArray;
};
type Edge = { lean: number; from: number; to: number };

/** The pair of edges along `a`, a side of a face whose other side is `b`. One lying level bounds the
 *  face's rows, and nothing along them. */
const edgeOf = (a: readonly number[], b: readonly number[]): Edge => {
  if (!a[1]) return { lean: 0, from: Number.NEGATIVE_INFINITY, to: Number.POSITIVE_INFINITY };
  const lean = a[0] / a[1];
  const over = b[0] - b[1] * lean;
  return { lean, from: Math.min(0, over), to: Math.max(0, over) };
};

/** A face with less of itself than this to see, of a pixel, is edge on. */
const EDGE_ON = 1e-6;
/** The first whole pixel from `at` on. A face ends where the next begins, so what is a hair short
 *  of a pixel is on it for both, and rounding leaves no hole between them. */
const pixelFrom = (at: number) => Math.ceil(at - 1e-6);

/** Every value of a colour channel, times `k`. */
const times = (k: number) => Uint8ClampedArray.from({ length: 256 }, (_, c) => c * k);

/** `whole` with the part in hand seen through what is before it, which is so `clear`, 0 to 1: `part` is
 *  the same picture of the part alone. Where nothing is before it the two are alike, and it stays as it is. */
export function throughTo(whole: ImageData, part: ImageData, clear: number): ImageData {
  const [to, from] = [whole.data, part.data];
  for (let i = 0; i < to.length; i += 4) {
    if (!from[i + 3]) continue;
    for (let c = i; c < i + 3; c++) to[c] = Math.round(to[c] + (from[c] - to[c]) * clear);
  }
  return whole;
}

/** `v` from `orbit`, `side` pixels square at `scale` pixels a voxel, `at` in its middle; what no
 *  voxel covers is clear. Cut by `section`, the cut itself is in the art's own colours and what is
 *  seen past it darker, so what is solid there reads apart from what lies behind. `light` is how
 *  much of the lighting shows, none of it leaving each voxel's own colour.
 *
 *  Only the faces toward the viewer with nothing against them are drawn, the farthest first: a
 *  thing has far fewer of those than its picture has pixels. */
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
  const { e, r, u } = axesOf(orbit);
  const dir = alongOf(e);
  const { lo, hi, across } = leftBy(v, dir, section);
  // A cell across, down and nearer, in pixels right and down; and the grid's own corner.
  const ways = [
    [r[0] * scale, -u[0] * scale],
    [-r[1] * scale, u[1] * scale],
    [r[2] * scale, -u[2] * scale],
  ];
  const corner: Vec = [-v.w / 2 - at[0], v.h / 2 - at[1], -v.d / 2 - at[2]];
  const left = side / 2 + dot(corner, r) * scale;
  const high = side / 2 - dot(corner, u) * scale;

  const faceOf = (axis: number, k: number): Face | null => {
    const [a, b] = ways.filter((_, i) => i !== axis);
    if (!dir[axis] || Math.abs(a[0] * b[1] - a[1] * b[0]) < EDGE_ON) return null;
    // It looks back along the ray, so it is on the cell's near end or its far one.
    const end = dir[axis] < 0 ? 1 : 0;
    return {
      x: ways[axis][0] * end,
      y: ways[axis][1] * end,
      top: Math.min(0, a[1]) + Math.min(0, b[1]),
      foot: Math.max(0, a[1]) + Math.max(0, b[1]),
      edges: [edgeOf(a, b), edgeOf(b, a)],
      lit: times(k),
    };
  };
  const past = section ? PAST : SUN;
  const faces = [0, 1, 2].map((axis) => {
    // Rows run down, the light's y up.
    const sign = Math.sign(dir[axis]);
    const lit = Math.max(0, (axis === 1 ? sign : -sign) * LIGHT[axis]);
    return faceOf(axis, (SUN - (SUN - SHADOW) * (1 - lit) * light) * past);
  });
  const cut = across < 0 ? null : faceOf(across, SUN);

  const { px, w, h } = v;
  const words = new Uint32Array(out.data.buffer);
  const draw = (f: Face, word: number, x: number, y: number) => {
    const { lit } = f;
    const [one, two] = f.edges;
    const colour =
      (0xff000000 |
        (lit[(word >>> 16) & 255] << 16) |
        (lit[(word >>> 8) & 255] << 8) |
        lit[word & 255]) >>>
      0;
    // Pixels are taken by their middles.
    const fx = x + f.x - 0.5;
    const fy = y + f.y - 0.5;
    const foot = Math.min(side, pixelFrom(fy + f.foot));
    for (let row = Math.max(0, pixelFrom(fy + f.top)); row < foot; row++) {
      const down = row - fy;
      const a = down * one.lean;
      const b = down * two.lean;
      const from = pixelFrom(fx + Math.max(a + one.from, b + two.from));
      const to = Math.min(side, pixelFrom(fx + Math.min(a + one.to, b + two.to)));
      for (let i = Math.max(0, from); i < to; i++) words[row * side + i] = colour;
    }
  };

  // Every cell left, the farthest first along each axis, and against which of its faces to look.
  const toward = dir.map((c) => (c < 0 ? 1 : -1));
  const first = toward.map((c, a) => (c > 0 ? lo[a] : hi[a] - 1));
  const end = toward.map((c, a) => (c > 0 ? hi[a] : lo[a] - 1));
  const steps = [toward[0], toward[1] * w, toward[2] * w * h];
  for (let z = first[2]; z !== end[2]; z += toward[2])
    for (let y = first[1]; y !== end[1]; y += toward[1])
      for (let x = first[0]; x !== end[0]; x += toward[0]) {
        const i = (z * h + y) * w + x;
        const word = px[i];
        if (!(word >>> 24)) continue;
        for (let axis = 0; axis < 3; axis++) {
          const edge = (axis === 0 ? x : axis === 1 ? y : z) + toward[axis] === end[axis];
          if (!edge && px[i + steps[axis]] >>> 24) continue;
          const f = edge && axis === across ? cut : faces[axis];
          if (!f) continue;
          draw(
            f,
            word,
            left + x * ways[0][0] + y * ways[1][0] + z * ways[2][0],
            high + x * ways[0][1] + y * ways[1][1] + z * ways[2][1],
          );
        }
      }
  return out;
}
