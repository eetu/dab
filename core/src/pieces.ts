import { TRANSPARENT } from "./format.ts";
import { type Box } from "./tree.ts";

// A piece of a drawing told by what it is: cells of some characters that touch, rather than a box
// that may catch a neighbour of the same colour. Touching counts corners, since a one-pixel diagonal
// line is one thing to look at.

type Cell = [x: number, y: number];

/** A cell of a piece, on a frame: the first unless given. */
export type Seed = { x: number; y: number; frame?: number };

export type PieceSpec = {
  /** Only what is in here. */
  box?: Box;
  /** Only cells of these characters, where any that is drawn would do. */
  chars?: string;
  /** Cells of these characters too, as far as they touch the piece: a leg's hoof. */
  attach?: string;
  /** Only what touches these. A frame without one is followed to from the nearest that has: each
   *  thing found there goes on as what overlaps it most in the next frame. */
  seeds?: readonly Seed[];
};

/** The cells `of` that touch `from`, out to where they end, with those of `from` that are `of`. */
function touching(from: Iterable<Cell>, of: (x: number, y: number) => boolean): Cell[] {
  const got = new Map<string, Cell>();
  const take = (x: number, y: number) => {
    const key = `${x},${y}`;
    if (got.has(key) || !of(x, y)) return;
    got.set(key, [x, y]);
    left.push([x, y]);
  };
  const left: Cell[] = [];
  for (const [x, y] of from) take(x, y);
  while (left.length) {
    const [x, y] = left.pop()!;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) take(x + i, y + j);
  }
  return [...got.values()];
}

/** Of what `of` has touching `blob`'s cells, the thing that overlaps it most. */
function followed(blob: readonly Cell[], of: (x: number, y: number) => boolean): Cell[] {
  const left = new Map(blob.map(([x, y]) => [`${x},${y}`, [x, y] as Cell]));
  let best: Cell[] = [];
  let most = 0;
  for (const [key, at] of left) {
    if (!left.delete(key) || !of(...at)) continue;
    const thing = touching([at], of);
    const shared = 1 + thing.filter(([x, y]) => left.delete(`${x},${y}`)).length;
    if (shared > most) [best, most] = [thing, shared];
  }
  return best;
}

/** A piece's cells in each of `frames`, and the frames that something of it was not found on. */
export function pieceIn(
  frames: readonly (readonly string[])[],
  { box, chars, attach, seeds }: PieceSpec,
): { cells: Cell[][]; lost: number[] } {
  const among =
    (f: number, of?: string) =>
    (x: number, y: number): boolean => {
      const ch = frames[f][y]?.[x] ?? TRANSPARENT;
      if (ch === TRANSPARENT || (of !== undefined && !of.includes(ch))) return false;
      return !box || (x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h);
    };
  const withAttached = (cells: Cell[], f: number): Cell[] => {
    if (!attach) return cells;
    const own = new Set(cells.map(([x, y]) => `${x},${y}`));
    const more = among(f, attach);
    return touching(cells, (x, y) => own.has(`${x},${y}`) || more(x, y));
  };
  if (!seeds) {
    const { x, y, w, h } = box ?? { x: 0, y: 0, w: Infinity, h: Infinity };
    const all = frames.map((rows, f) => {
      const of = among(f, chars);
      const cells: Cell[] = [];
      for (let j = Math.max(0, y); j < Math.min(rows.length, y + h); j++)
        for (let i = Math.max(0, x); i < Math.min(rows[j].length, x + w); i++)
          if (of(i, j)) cells.push([i, j]);
      return withAttached(cells, f);
    });
    return { cells: all, lost: [] };
  }

  const seeded = [...new Set(seeds.map((s) => s.frame ?? 0))].filter((f) => f in frames);
  const nearest = (f: number) =>
    seeded.reduce((a, b) => (Math.abs(b - f) < Math.abs(a - f) ? b : a), seeded[0]);
  /** Each thing of the piece as last seen by each frame, and whether it is on that one. */
  const things: { cells: Cell[]; here: boolean }[][] = [];
  for (const f of seeded) {
    const from = seeds.filter((s) => (s.frame ?? 0) === f);
    things[f] = from.map(({ x, y }) => ({
      cells: touching([[x, y]], among(f, chars)),
      here: among(f, chars)(x, y),
    }));
  }
  const away = (f: number) => Math.abs(f - nearest(f));
  const rest = frames.map((_, f) => f).filter((f) => !seeded.includes(f));
  if (!seeded.length) return { cells: frames.map(() => []), lost: rest };
  for (const f of rest.sort((a, b) => away(a) - away(b))) {
    const before = things[f + Math.sign(nearest(f) - f)];
    things[f] = before.map((thing) => {
      const cells = followed(thing.cells, among(f, chars));
      return cells.length ? { cells, here: true } : { ...thing, here: false };
    });
  }
  return {
    cells: frames.map((_, f) => {
      const here = things[f].filter((t) => t.here).flatMap((t) => t.cells);
      // Two things may have come together in a frame, and are one there.
      return withAttached([...new Map(here.map((c) => [c.join(), c])).values()], f);
    }),
    lost: frames.flatMap((_, f) => (things[f].every((t) => t.here) ? [] : [f])),
  };
}
