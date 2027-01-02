import { TRANSPARENT } from "./format.ts";
import { type Box } from "./tree.ts";

// What follows the form of a thing drawn: a line round it, and light falling on it.

type Cell = [x: number, y: number];

/** The thing meant: cells of these characters, or of any. */
type Of = { chars?: string };

const isIn = (rows: readonly string[], chars?: string) => (x: number, y: number) => {
  const ch = rows[y]?.[x] ?? TRANSPARENT;
  return ch !== TRANSPARENT && (chars === undefined || chars.includes(ch));
};

const SIDES: readonly Cell[] = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // prettier-ignore
const CORNERS: readonly Cell[] = [[1, -1], [1, 1], [-1, 1], [-1, -1]]; // prettier-ignore

export type Outline = Of & {
  /** On the cells beside the thing, or on its own along its edge. */
  side?: "outside" | "inside";
  /** Round its corners too, where the line would otherwise turn by a diagonal step. */
  corners?: boolean;
  /** Outside: over what else is drawn beside it, where only empty cells would do. */
  over?: boolean;
  /** Only the cells of the line in here; the thing is all of it, in here or not. */
  box?: Box;
};

/** The cells of a line round what is drawn, and round its holes. Outside a thing that reaches the edge
 *  of the grid, some are off it. */
export function outlinePoints(
  rows: readonly string[],
  { chars, side = "outside", corners, over, box }: Outline = {},
): Cell[] {
  const own = isIn(rows, chars);
  const drawn = isIn(rows);
  const beside = corners ? [...SIDES, ...CORNERS] : SIDES;
  const out = new Map<string, Cell>();
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!own(x, y)) continue;
      const apart = beside
        .map(([i, j]): Cell => [x + i, y + j])
        .filter(([i, j]) => !own(i, j) && (side === "inside" || over || !drawn(i, j)));
      for (const at of side === "inside" ? (apart.length ? [[x, y] as Cell] : []) : apart)
        if (!box || inBox(at, box)) out.set(at.join(), at);
    }
  });
  return [...out.values()];
}

const inBox = ([x, y]: Cell, box: Box) =>
  x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h;

/** Where light comes from, and the way it goes. */
const WAYS = {
  top: [0, 1],
  "top-right": [-1, 1],
  right: [-1, 0],
  "bottom-right": [-1, -1],
  bottom: [0, -1],
  "bottom-left": [1, -1],
  left: [1, 0],
  "top-left": [1, 1],
} as const satisfies Record<string, Cell>;

export type Light = keyof typeof WAYS;
export const LIGHTS = Object.keys(WAYS) as Light[];

export type Shade = Of & {
  /** The characters from the lit side to the far one; `.` leaves the cells of its band as they are. */
  bands: string;
  from?: Light;
  /** How wide each band is beside the others; alike unless given. */
  widths?: readonly number[];
  /** Only what of the thing is in here. */
  box?: Box;
};

/**
 * What is drawn in bands from light to dark. They are measured on each line the light goes along,
 * from where the thing begins on it to where it ends, so they bend as its outline does and a hull
 * narrowing to its nose has all of them there too. A hole in it is passed over.
 */
export function shadeCells(
  rows: readonly string[],
  { chars, bands, from = "top", widths, box }: Shade,
): [x: number, y: number, ch: string][] {
  const own = isIn(rows, chars);
  const [dx, dy] = WAYS[from];
  /** How far a step along a line goes in `x * dx + y * dy`. */
  const step = dx * dx + dy * dy;
  const lines = new Map<number, { at: number; cell: Cell }[]>();
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!own(x, y) || (box && !inBox([x, y], box))) continue;
      const line = x * dy - y * dx;
      const cells = lines.get(line) ?? [];
      lines.set(line, cells);
      cells.push({ at: x * dx + y * dy, cell: [x, y] });
    }
  });
  const wide = Array.from(bands, (_, i) => widths?.[i] ?? 1);
  const all = wide.reduce((a, b) => a + b, 0);
  let sum = 0;
  const ends = wide.map((w) => (sum += w) / all);
  return [...lines.values()].flatMap((cells) => {
    const ats = cells.map(({ at }) => at);
    const first = Math.min(...ats);
    const long = Math.max(...ats) - first + step;
    return cells.flatMap(({ at, cell: [x, y] }): [number, number, string][] => {
      const along = (at - first + step / 2) / long;
      const ch = bands[ends.findIndex((end) => along < end)] ?? bands[bands.length - 1];
      return ch === TRANSPARENT ? [] : [[x, y, ch]];
    });
  });
}
