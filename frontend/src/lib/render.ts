// Drawing an assembly: a node's grid, its parts in order, and the parts of
// those.
//
// Shared by the canvas and the preview rather than written twice, so the two
// cannot disagree about what a sprite looks like. The walk is core's `standing`,
// the one a game draws with through `@anarkisti/dab/core`, so what the editor
// shows is what is drawn.
import {
  cellColour,
  depthOf,
  flipRows,
  gridAt,
  gridIn,
  mirrors,
  rowsIn,
  seenThrough,
  type SpriteBody,
  type Standing,
  standing,
  TRANSPARENT,
} from "dab-core";

/** How one node is drawn. The editor dims everything but the node being edited;
 *  the preview draws the whole thing full, because that is what will be drawn.
 *  `ghost` is what comes before this one, a frame or a slice, and `ghostNext` the
 *  slice after it. */
export type NodeStyle = "full" | "dim" | "outline" | "ghost" | "ghostNext";

export type PaintOptions = {
  /** Which frame a node shows. A part's frame is its own — that is the point of
   *  parts — so this is asked per node rather than read off one index. */
  frameOf: (path: string[], node: SpriteBody) => number;
  /** What a `use` part draws; null for a name the folder has not got. */
  resolve: (name: string) => SpriteBody | null;
  variant: string | null;
  /**
   * Whether a node's OWN grid is hidden. Per node, not per subtree: hiding a
   * body to look at the parts on it is the reason to hide anything here, and a
   * child that should go too has an eye of its own.
   */
  hidden?: (path: string[]) => boolean;
};

const DIM_ALPHA = 0.72;
/** How far a dimmed cell is pulled toward grey. Alpha alone had to go so low
 *  to read as background that the art looked broken; most of the work is
 *  better done by draining the colour and leaving the shape solid. */
const DIM_DESATURATE = 0.55;
/** Between dark and light, for it to show on either backdrop. */
const OUTLINE_INK = "rgba(112,134,170,0.8)";

/** A colour with most of its chroma taken out, kept at the same lightness —
 *  and at the same opacity, which is a property of the material rather than a
 *  way of drawing it back. */
function drained(hex: string): string {
  if (hex[0] !== "#" || (hex.length !== 7 && hex.length !== 9)) return hex;
  const n = parseInt(hex.slice(1, 7), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const grey = 0.299 * r + 0.587 * g + 0.114 * b;
  const mix = (c: number) => Math.round(c + (grey - c) * DIM_DESATURATE);
  const a = hex.length === 9 ? parseInt(hex.slice(7, 9), 16) / 255 : 1;
  return `rgba(${mix(r)},${mix(g)},${mix(b)},${a})`;
}

/**
 * The onion skin's colour, and how far a cell is pulled toward it.
 *
 * Tinted rather than merely faint, which is what every animation tool that has
 * had this feature for thirty years does — Aseprite washes the past blue and
 * the future red. A ghost in the art's OWN colours is a ghost that can be read
 * as the art, and after Duplicate, where the frame behind is the same drawing,
 * it is indistinguishable from it. Cool, because the thing it must never be
 * mistaken for is the accent, and because a wash toward blue reads as distance.
 * The slice after is green, as far from the accent as from the blue.
 */
const GHOST_INK = {
  ghost: { r: 90, g: 150, b: 255 },
  ghostNext: { r: 70, g: 215, b: 120 },
};
const GHOST_WASH = 0.75;

/** A colour washed toward the ghost ink, keeping its own lightness so the
 *  drawing's shape survives the tint. */
function ghosted(hex: string, style: keyof typeof GHOST_INK): string {
  const ink = GHOST_INK[style];
  if (hex[0] !== "#" || (hex.length !== 7 && hex.length !== 9)) return hex;
  const n = parseInt(hex.slice(1, 7), 16);
  const mix = (c: number, to: number) => Math.round(c + (to - c) * GHOST_WASH);
  const a = hex.length === 9 ? parseInt(hex.slice(7, 9), 16) / 255 : 1;
  return `rgba(${mix((n >> 16) & 255, ink.r)},${mix((n >> 8) & 255, ink.g)},${mix(n & 255, ink.b)},${a})`;
}

/** A silhouette is the cells with a hole or the void on one of their sides. */
const onEdge = (rows: string[], x: number, y: number): boolean =>
  (rows[y - 1]?.[x] ?? TRANSPARENT) === TRANSPARENT ||
  (rows[y + 1]?.[x] ?? TRANSPARENT) === TRANSPARENT ||
  (rows[y]?.[x - 1] ?? TRANSPARENT) === TRANSPARENT ||
  (rows[y]?.[x + 1] ?? TRANSPARENT) === TRANSPARENT;

/**
 * One grid, at an offset. The colour rule is the format's whole contract:
 * `variant?.[ch] ?? palette[ch]`, with `.` transparent.
 */
export function paintRows(
  g: CanvasRenderingContext2D,
  rows: string[],
  node: SpriteBody,
  ox: number,
  oy: number,
  variant: string | null,
  style: NodeStyle = "full",
  /**
   * How solid to paint it, for a caller drawing a ghost of something.
   *
   * It has to be a parameter rather than a `globalAlpha` the caller sets around
   * the call, because this function sets that itself for the dim style — so the
   * onion skin, which did exactly that, has been drawing the previous frame at
   * full strength. A duplicated frame under a turned one then reads as one
   * frame holding both, which is how it was found.
   */
  alpha = 1,
): void {
  g.globalAlpha = style === "dim" ? DIM_ALPHA : alpha;
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      if (row[x] === TRANSPARENT) continue;
      if (style === "outline" && !onEdge(rows, x, y)) continue;
      const colour = style === "outline" ? OUTLINE_INK : cellColour(node, row[x], variant);
      if (!colour) continue;
      g.fillStyle =
        style === "dim"
          ? drained(colour)
          : style === "ghost" || style === "ghostNext"
            ? ghosted(colour, style)
            : colour;
      g.fillRect(ox + x, oy + y, 1, 1);
    }
  }
  g.globalAlpha = 1;
}

/** A body of the assembly as it shows: its rows, the way they are turned there. */
export type Shown = Standing & { rows: string[] };

/** All of a body in one grid: every slice of it, looked through from the front. */
export function lookedThrough({ body, frame, flip }: Standing, variant: string | null): string[] {
  const deep = depthOf(body);
  const grids = Array.from({ length: deep }, (_, n) => {
    const grid = gridAt(body, mirrors(flip).d ? deep - 1 - n : n);
    return rowsIn(grid ?? body, frame, variant);
  });
  return flipRows(deep > 1 ? seenThrough(grids) : grids[0], flip);
}

/** What `walk` has on a slice, in drawing order; `whole` bodies are looked through instead. */
export function shownOn(
  walk: readonly Standing[],
  slice: number,
  variant: string | null,
  whole: (path: string[]) => boolean = () => false,
): Shown[] {
  return walk.flatMap((it) => {
    if (whole(it.path)) return [{ ...it, rows: lookedThrough(it, variant) }];
    const grid = gridIn(it, slice);
    return grid ? [{ ...it, rows: flipRows(rowsIn(grid, it.frame, variant), it.flip) }] : [];
  });
}

export function paintShown(
  g: CanvasRenderingContext2D,
  shown: readonly Shown[],
  ox: number,
  oy: number,
  variant: string | null,
  style: (path: string[]) => NodeStyle = () => "full",
): void {
  for (const { rows, body, x, y, path } of shown)
    paintRows(g, rows, body, ox + x, oy + y, variant, style(path));
}

/** All of `node` as it is seen from the front, its slices and the parts on them: in every cell what
 *  lies nearest. */
export function paintFront(
  g: CanvasRenderingContext2D,
  node: SpriteBody,
  { variant, ...view }: PaintOptions,
): void {
  const walk = standing(node, 0, view);
  const taken = new Uint8Array(node.w * node.h);
  for (let n = 0; n < depthOf(node); n++) {
    // What is drawn last on a slice is nearest on it.
    for (const { rows, body, x, y } of shownOn(walk, n, variant).reverse()) {
      for (let j = Math.max(0, -y); j < Math.min(body.h, node.h - y); j++) {
        for (let i = Math.max(0, -x); i < Math.min(body.w, node.w - x); i++) {
          const at = (y + j) * node.w + x + i;
          if (taken[at] || rows[j][i] === TRANSPARENT) continue;
          taken[at] = 1;
          g.fillStyle = cellColour(body, rows[j][i], variant) ?? "transparent";
          g.fillRect(x + i, y + j, 1, 1);
        }
      }
    }
  }
}

/** `node` and its parts, as they are on its own grid. A `use` name the folder has not got draws
 *  nothing, which the tree reports. */
export function paintAssembly(
  g: CanvasRenderingContext2D,
  node: SpriteBody,
  ox: number,
  oy: number,
  opts: PaintOptions,
): void {
  const walk = standing(node, 0, {
    resolve: opts.resolve,
    frameOf: opts.frameOf,
    hidden: opts.hidden,
  });
  paintShown(g, shownOn(walk, 0, opts.variant), ox, oy, opts.variant);
}
