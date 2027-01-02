import { type CellEdit, frameEdits } from "./carry.ts";
import { NOTHING, type Resolve, spanOf, uncuttable, wayOf } from "./cuts.ts";
import { decalNames, withGrids } from "./decals.ts";
import {
  blankFrame,
  isPartRef,
  type Level,
  type Part,
  type Slice,
  type SpriteBody,
  TRANSPARENT,
} from "./format.ts";
import { allChars, nextFreeChar, renameChar } from "./palette.ts";
import { patch } from "./patch.ts";
import { recutSlices } from "./slices.ts";
import { surfaceOf, type Voxel } from "./surface.ts";

// A sprite made by a script and then drawn on by hand, and the script run again: the new art with the
// hand's edits on it. Three files say all there is to know, the art the hand began from, what the hand
// made of it, and the new art. What one side alone changed is that side's. What both changed,
// differently, is a clash: one side has it, and every one is told. A cell given another colour is paint
// on it, and says nothing of whether the cell is there: that is the new art's to say.

/** A cell both changed: what each has there, in the new art's cells. */
export type CellClash = {
  slice: number;
  frame: number;
  /** Whose decals, or null for the drawing. */
  variant: string | null;
  x: number;
  y: number;
  hand: string;
  generated: string;
};

/** A cell the hand gave another colour, and what colour, where the new art has nothing to paint. */
export type LostPaint = Omit<CellClash, "generated">;

/** What a rebase did at a node that had something to settle. */
export type NodeRebase = {
  /** As `nodeAt` takes it: `[]` the sprite. Its slices are told with it. */
  path: string[];
  /** Cells the hand had changed that are as the hand has them now. */
  kept: number;
  clashes: CellClash[];
  /** Of the cells painted on a sprite in depth, those that went in or out with its surface. */
  followed: number;
  /** Paint left out, where it was in the new art's cells. */
  lost: LostPaint[];
  /** Cells the hand had changed that the new art has no room for. */
  off: number;
  /** How far the edits went to be where the same art is now, and how much of what surrounded them
   *  was found again there. */
  moved?: { dx: number; dy: number; matched: number; of: number };
  /** Anything else both changed: what it is, and what each has. */
  values: { what: string; hand: string; generated: string }[];
  /** A colour of the hand's whose character is another colour in the new art, and the one it got. */
  renamed: { from: string; to: string }[];
};

export type RebaseOptions = {
  /** Who has what both changed: the hand unless given. */
  prefer?: "hand" | "generated";
  /** Look this far, in cells, for where the art the hand drew on has gone in a grid of the same size.
   *  One of another size is looked through as far as it grew or shrank. */
  search?: number;
  /** Where it has gone, in place of looking. */
  at?: { dx: number; dy: number };
  resolve?: Resolve;
};

const same = (a: unknown, b: unknown): boolean =>
  a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** One of a thing for each of the three. */
type Three<V> = { base: V; hand: V; made: V };
const three = <V, W>({ base, hand, made }: Three<V>, of: (v: V) => W): Three<W> => ({
  base: of(base),
  hand: of(hand),
  made: of(made),
});

/** Names in the new art's order, or in the hand's if the hand reordered them; what the other has
 *  besides comes after what is before it there. */
function inOrder({ base, hand, made }: Three<readonly string[]>): string[] {
  const both = (a: readonly string[], b: readonly string[]) => a.filter((name) => b.includes(name));
  const reordered = !same(both(hand, base), both(base, hand));
  const [lead, more] = reordered ? [hand, made] : [made, hand];
  const out = [...lead];
  more.forEach((name, i) => {
    if (out.includes(name)) return;
    const before = more
      .slice(0, i)
      .reverse()
      .find((n) => out.includes(n));
    out.splice(before === undefined ? 0 : out.indexOf(before) + 1, 0, name);
  });
  return out;
}

type Settle = <V>(what: string, of: Three<V>, told?: (v: V) => string) => V;

const tell = (v: unknown): string =>
  v === undefined ? "none" : typeof v === "string" ? v : JSON.stringify(v);

/** What each has under each name, settled one by one; none left, none at all. */
function settleAll<V>(
  of: Three<Readonly<Record<string, V>> | undefined>,
  settle: (name: string, of: Three<V | undefined>) => V | undefined,
): Record<string, V> | undefined {
  const names = inOrder(three(of, (v) => Object.keys(v ?? {})));
  const entries = names.flatMap((name): [string, V][] => {
    const value = settle(
      name,
      three(of, (v) => v?.[name]),
    );
    return value === undefined ? [] : [[name, value]];
  });
  return entries.length ? Object.fromEntries(entries) : undefined;
}

/** What character `ch` is in `s`: its colour, or those of the variants that alone have it. */
const meaning = (s: SpriteBody, ch: string): unknown =>
  s.palette[ch]?.toLowerCase() ??
  Object.entries(s.variants ?? {}).flatMap(([name, own]) => (ch in own ? [[name, own[ch]]] : []));

/** `hand` with each colour it gained under a character that is another colour in `made` moved to one
 *  that is free in all three. */
function apart(of: Three<SpriteBody>): { hand: SpriteBody; renamed: NodeRebase["renamed"] } {
  const { base, made } = of;
  let { hand } = of;
  const [was, theirs] = [allChars(base), allChars(made)];
  const renamed: NodeRebase["renamed"] = [];
  for (const from of allChars(hand)) {
    if (was.has(from) || !theirs.has(from) || same(meaning(hand, from), meaning(made, from)))
      continue;
    const palette = { ...base.palette, ...made.palette, ...hand.palette };
    const variants = Object.fromEntries(
      [base, made, hand].flatMap((s, i) =>
        Object.entries(s.variants ?? {}).map(([name, own]) => [`${i} ${name}`, own]),
      ),
    );
    const to = nextFreeChar({ ...hand, palette, variants });
    if (!to) continue;
    hand = renameChar(hand, from, to);
    renamed.push({ from, to });
  }
  return { hand, renamed };
}

const gridsOf = (s: SpriteBody): Slice[] => [s, ...(s.slices ?? [])];
/** A grid's rows on a frame, or those of a variant's decals on it, which may be none. */
const rowsOf = (grid: Slice | undefined, frame: number, variant: string | null) =>
  (variant === null ? grid?.frames : grid?.decals?.[variant])?.[frame] ?? [];
const drawing = (s: SpriteBody) => [
  s.w,
  s.h,
  s.frames,
  s.decals,
  s.slices?.map((l) => [l.frames, l.decals]),
];

/** What the hand changed on one grid and frame, and what was round it. */
type Edited = {
  slice: number;
  frame: number;
  variant: string | null;
  edits: CellEdit[];
  round: { x: number; y: number; ch: string }[];
};

function editsOf({ base, hand }: Three<SpriteBody>): Edited[] {
  const [was, now] = [gridsOf(base), gridsOf(hand)];
  const variants = [null, ...new Set([...decalNames(base), ...decalNames(hand)])];
  return now.flatMap((grid, slice) =>
    grid.frames.flatMap((_, frame) =>
      variants.flatMap((variant): Edited[] => {
        const before = rowsOf(was[slice], frame, variant);
        const edits = frameEdits(before, rowsOf(grid, frame, variant));
        if (!edits.length) return [];
        const rows = rowsOf(was[slice], frame, null);
        const near = new Map<string, { x: number; y: number; ch: string }>();
        for (const e of edits)
          for (let y = e.y - 1; y <= e.y + 1; y++)
            for (let x = e.x - 1; x <= e.x + 1; x++) {
              const ch = rows[y]?.[x] ?? TRANSPARENT;
              if (ch !== TRANSPARENT) near.set(`${x},${y}`, { x, y, ch });
            }
        return [{ slice, frame, variant, edits, round: [...near.values()] }];
      }),
    ),
  );
}

/** Cells enough to tell where a thing is by. */
const ENOUGH = 4000;
const thinned = (all: readonly Edited[]): Edited[] => {
  const every = Math.ceil(all.reduce((n, e) => n + e.round.length, 0) / ENOUGH);
  return all.map((e) => ({ ...e, round: e.round.filter((_, i) => i % every === 0) }));
};

/** Every drawn cell of `s`, as if all of it had been edited. */
const wholeOf = (s: SpriteBody): Edited[] =>
  gridsOf(s).flatMap((grid, slice) =>
    grid.frames.map((rows, frame) => ({
      ...{ slice, frame, variant: null, edits: [] },
      round: rows.flatMap((row, y) =>
        Array.from(row, (ch, x) => ({ x, y, ch })).filter(({ ch }) => ch !== TRANSPARENT),
      ),
    })),
  );

/** The steps from none to `by`, and `more` each way, the nearest first. */
const steps = (by: number, more = 0): number[] => {
  const [lo, hi] = [Math.min(0, by) - more, Math.max(0, by) + more];
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).sort(
    (a, b) => Math.abs(a) - Math.abs(b),
  );
};

/** Where in `made` what surrounded the edits is found again: how far along the grid, one for all of
 *  them, and which slice each slice's are on. */
function found(all: readonly Edited[], of: Three<SpriteBody>, { search = 0, at }: RebaseOptions) {
  const { base, made } = of;
  const grids = gridsOf(made);
  const resized = base.w !== made.w || base.h !== made.h;
  const more = resized ? 0 : search;
  const deeper = steps(grids.length - gridsOf(base).length);
  const slices = [...new Set(all.map((e) => e.slice))];
  let best = { dx: 0, dy: 0, matched: -1, on: new Map<number, number>() };
  for (const dy of at ? [at.dy] : steps(made.h - base.h, more)) {
    for (const dx of at ? [at.dx] : steps(made.w - base.w, more)) {
      const on = new Map<number, number>();
      let matched = 0;
      for (const slice of slices) {
        let most = -1;
        for (const dz of deeper) {
          let n = 0;
          for (const { frame, round } of all.filter((e) => e.slice === slice)) {
            const rows = rowsOf(grids[slice + dz], frame, null);
            for (const c of round) if (rows[c.y + dy]?.[c.x + dx] === c.ch) n++;
          }
          if (n <= most) continue;
          most = n;
          on.set(slice, slice + dz);
        }
        matched += most;
      }
      const nearer = Math.abs(dx) + Math.abs(dy) < Math.abs(best.dx) + Math.abs(best.dy);
      if (matched > best.matched || (matched === best.matched && nearer))
        best = { dx, dy, matched, on };
    }
  }
  return { ...best, of: all.reduce((n, e) => n + e.round.length, 0) };
}

/** Why the hand's edits to a node cannot be told from what was there, or null. */
function unlike({ base, hand }: Three<SpriteBody>): string | null {
  const size = (s: SpriteBody) => `${s.w}×${s.h}`;
  if (size(base) !== size(hand)) return `its size changed from ${size(base)} to ${size(hand)}`;
  const count = (what: string, a: number, b: number) =>
    a === b ? null : `its number of ${what} changed from ${a} to ${b}`;
  return (
    count("frames", base.frames.length, hand.frames.length) ??
    count("slices", gridsOf(base).length, gridsOf(hand).length)
  );
}

class Unlike extends Error {}

/** One node of the three, and all that is in it. */
function rebased(
  path: string[],
  given: Three<SpriteBody>,
  options: RebaseOptions,
  told: NodeRebase[],
): SpriteBody {
  const { hand, renamed } = apart(given);
  const of = { ...given, hand };
  const { base, made } = of;
  const prefer = options.prefer ?? "hand";
  const report: NodeRebase = {
    ...{ path, kept: 0, clashes: [], followed: 0, lost: [], off: 0, values: [], renamed },
  };
  told.push(report);
  const settle: Settle = (what, { base, hand, made }, show = tell) => {
    if (same(hand, base) || same(hand, made)) return made;
    if (same(made, base)) return hand;
    report.values.push({ what, hand: show(hand), generated: show(made) });
    return prefer === "hand" ? hand : made;
  };

  // The drawing: one side's as it is where the other left it alone.
  let drawn: SpriteBody = same(drawing(made), drawing(base)) ? hand : made;
  const resized = made.w !== base.w || made.h !== base.h;
  let moved = { dx: 0, dy: 0 };
  if (drawn === made) {
    const mine = !same(drawing(hand), drawing(base));
    const why = mine && unlike(of);
    if (why) throw new Unlike(`${path.join("/") || "the sprite"} had ${why}`);
    const edited = mine ? editsOf(of) : [];
    if (edited.length || (resized && hand.parts)) {
      const place = found(thinned(edited.length ? edited : wholeOf(base)), of, options);
      moved = place;
      if (edited.length && (place.dx || place.dy || options.at || resized))
        report.moved = { dx: place.dx, dy: place.dy, matched: place.matched, of: place.of };
      drawn = withEdits(of, edited, place, prefer, report);
    }
  }

  const colours = (what: string, from: Three<Record<string, string> | undefined>) =>
    settleAll(from, (ch, value) => settle(`${what} ${ch}`, value));
  const palette =
    colours(
      "colour",
      three(of, (s) => s.palette),
    ) ?? {};
  const materials = colours(
    "material of",
    three(of, (s) => s.materials),
  );
  const variants = settleAll(
    three(of, (s) => s.variants),
    (name, own) => {
      if (!own.hand || !own.made) return settle(`variant ${name}`, own);
      return colours(`variant ${name}, colour`, own) ?? {};
    },
  );
  const count = drawn.frames.length;
  const animations = settleAll(
    three(of, (s) => s.animations),
    (name, run) => {
      const left = settle(`animation ${name}`, run)?.filter((f) => f < count);
      return left?.length ? left : undefined;
    },
  );

  const parts = settleParts(path, of, movedBy(of, moved, options), settle, options, told);
  const levels = settleAll(
    three(of, (s) => Object.fromEntries((s.levels ?? []).map((l) => [l.name, l]))),
    (name, level: Three<Level | undefined>) => {
      const { base, hand, made } = level;
      if (!hand || !made || !base) return settle(`level ${name}`, level, kept);
      return rebased([`@${name}`], { base, hand, made }, options, told) as Level;
    },
  );
  const names = inStep(drawn, (n) =>
    settle(
      `name of slice ${n}`,
      three(of, (s) => nameOf(s, n)),
    ),
  );
  return withColours(
    patch(hand, {
      ...{ w: drawn.w, h: drawn.h, frames: drawn.frames, decals: drawn.decals, ...names },
      ...{ palette, materials, variants, animations },
      parts: parts.length ? parts : undefined,
      levels: levels && Object.values(levels),
    }),
    [made, hand, base],
  );
}

const nameOf = (s: SpriteBody, slice: number) => (slice ? s.slices?.[slice - 1]?.name : s.front);

/** The slices of `drawn` and the front's name, each called what `name` says. */
const inStep = (drawn: SpriteBody, name: (slice: number) => string | undefined) => ({
  front: name(0),
  slices: drawn.slices?.map(({ name: _, ...slice }, i) => {
    const called = name(i + 1);
    return { ...(called && { name: called }), ...slice };
  }),
});

/** Whether an edit is paint on a cell that is there, or else it is the cell come or gone. */
const isPaint = (variant: string | null, { was, now }: CellEdit) =>
  now !== TRANSPARENT && (variant !== null || was !== TRANSPARENT);

/** Where the paint on a sprite in depth goes: on the surface it was on, which may be further in or out. */
function onSurface(
  { base, hand, made }: Three<SpriteBody>,
  edited: readonly Edited[],
  at: (cell: Voxel) => Voxel,
): Map<CellEdit, Voxel | null> {
  const goes = new Map<CellEdit, Voxel | null>();
  if (!base.slices || !made.slices) return goes;
  const together = new Map<string, { frame: number; paint: Map<Voxel, CellEdit> }>();
  for (const { slice, frame, variant, edits } of edited) {
    const key = `${frame} ${variant ?? ""}`;
    const { paint } = together.get(key) ?? { paint: new Map<Voxel, CellEdit>() };
    for (const e of edits) if (isPaint(variant, e)) paint.set([e.x, e.y, slice], e);
    together.set(key, { frame, paint });
  }
  const solid = (s: SpriteBody, frame: number) => gridsOf(s).map((g) => g.frames[frame] ?? []);
  for (const { frame, paint } of together.values()) {
    const [from, painted, to] = [base, hand, made].map((s) => solid(s, frame));
    const where = surfaceOf(from, painted, to, [...paint.keys()], at);
    for (const [cell, on] of where) goes.set(paint.get(cell)!, on);
  }
  return goes;
}

/** The new art with the hand's edits put down at `place`. */
function withEdits(
  of: Three<SpriteBody>,
  edited: readonly Edited[],
  place: ReturnType<typeof found>,
  prefer: RebaseOptions["prefer"],
  report: NodeRebase,
): SpriteBody {
  const { made } = of;
  const names = [...new Set([...decalNames(made), ...edited.flatMap((e) => e.variant ?? [])])];
  const blank = blankFrame(made.w, made.h);
  const grids = gridsOf(made).map(({ name, frames, decals }) => ({
    name,
    drawing: frames.map((rows) => rows.map((row) => [...row])),
    decals: new Map(
      names.map((of) => [
        of,
        frames.map((_, f) => {
          const rows = decals?.[of]?.[f];
          return (rows?.length ? rows : blank).map((row) => [...row]);
        }),
      ]),
    ),
  }));
  const at = ([x, y, z]: Voxel): Voxel => [x + place.dx, y + place.dy, place.on.get(z) ?? z];
  const goes = onSurface(of, edited, at);
  // The drawing first, as a decal goes only on what is drawn.
  const inTurn = [...edited].sort((a, b) => +(a.variant !== null) - +(b.variant !== null));
  for (const { slice: from, frame, variant, edits } of inTurn) {
    for (const edit of edits) {
      const { was, now } = edit;
      const straight = at([edit.x, edit.y, from]);
      const to = goes.get(edit);
      const [x, y, slice] = to ?? straight;
      const grid = grids[slice];
      const rows = (variant === null ? grid?.drawing : grid?.decals.get(variant))?.[frame];
      if (rows?.[y]?.[x] === undefined) {
        report.off++;
        continue;
      }
      if (isPaint(variant, edit) && (to === null || grid.drawing[frame][y][x] === TRANSPARENT)) {
        report.lost.push({ slice, frame, variant, x, y, hand: now });
        continue;
      }
      // As it was made: another edit may have come to the same cell of the surface.
      const there = rowsOf(gridsOf(made)[slice], frame, variant)[y]?.[x] ?? TRANSPARENT;
      if (there !== was && there !== now) {
        report.clashes.push({ slice, frame, variant, x, y, hand: now, generated: there });
        if (prefer === "generated") continue;
      } else report.kept++;
      if (!same([x, y, slice], straight)) report.followed++;
      rows[y][x] = now;
    }
  }
  const [front, ...slices] = grids.map(({ name, drawing, decals }) => {
    const frames = drawing.map((rows) => rows.map((row) => row.join("")));
    const on = [...decals].map(([of, all]) => [
      of,
      all.map((rows, f) =>
        rows.map((row, y) =>
          row.map((ch, x) => (drawing[f][y][x] === TRANSPARENT ? TRANSPARENT : ch)).join(""),
        ),
      ),
    ]);
    return { ...(name && { name }), ...withGrids(frames, Object.fromEntries(on)) };
  });
  return patch(made, {
    frames: front.frames,
    decals: front.decals,
    slices: slices.length ? slices : undefined,
  });
}

const kept = (v: unknown) => (v === undefined ? "removed" : "changed");

type Place = { x: number; y: number; z?: number };

/** Where a part's place on the old art is on the new. In depth it goes with the slice of its own that is
 *  nearest to an end: a wheel stays flush with the side it is on. */
function movedBy(
  of: Three<SpriteBody>,
  { dx, dy }: { dx: number; dy: number },
  { resolve }: RebaseOptions,
): (p: Part) => Place {
  const { base, hand, made } = of;
  const last = gridsOf(base).length - 1;
  const parted = hand.parts ?? base.parts;
  const on =
    parted && last !== gridsOf(made).length - 1
      ? found(thinned(wholeOf(base)), of, { at: { dx, dy } }).on
      : undefined;
  return (p) => {
    const [x, y, z] = [p.x + dx, p.y + dy, p.z ?? 0];
    if (!on) return { x, y, z: p.z };
    const end = z + (spanOf(p, wayOf(hand), resolve)?.deep ?? 1) - 1;
    const by = Math.min(last, Math.max(0, z + end > last ? end : z));
    return { x, y, z: z + (on.get(by) ?? by) - by || undefined };
  };
}

/** The parts, by name. A place is measured on the new art, which the hand's went to with what it was
 *  drawn on. */
function settleParts(
  path: string[],
  of: Three<SpriteBody>,
  moved: (p: Part) => Place,
  settle: Settle,
  options: RebaseOptions,
  told: NodeRebase[],
): Part[] {
  const byName = (s: SpriteBody, along: boolean) =>
    Object.fromEntries((s.parts ?? []).map((p) => [p.name, along ? { ...p, ...moved(p) } : p]));
  const all = {
    base: byName(of.base, true),
    hand: byName(of.hand, true),
    made: byName(of.made, false),
  };
  const parts = settleAll<Part>(all, (name, part) => {
    const { base, hand, made } = part;
    const where = `part ${name}`;
    if (!base || !hand || !made) return settle(where, part, kept);
    const at = <K extends "x" | "y" | "z" | "behind" | "flip">(key: K) =>
      settle(
        `${where}, ${key}`,
        three<Part, Part[K]>({ base, hand, made }, (p) => p[key]),
      );
    const [z, behind, flip] = [at("z"), at("behind"), at("flip")];
    const placed = {
      name,
      x: at("x"),
      y: at("y"),
      ...(z && { z }),
      ...(behind && { behind }),
      ...(flip && { flip }),
    };
    if (isPartRef(base) || isPartRef(hand) || isPartRef(made)) {
      const bare = ({ name: _n, x: _x, y: _y, z: _z, behind: _b, flip: _f, ...own }: Part) => own;
      const own = settle(
        where,
        three<Part, ReturnType<typeof bare>>({ base, hand, made }, bare),
        (v) => ("use" in v ? `borrows ${String(v.use)}` : "has its own pixels"),
      );
      return { ...own, ...placed } as Part;
    }
    return { ...rebased([...path, name], { base, hand, made }, options, told), ...placed } as Part;
  });
  return Object.values(parts ?? {});
}

/** `s` with a colour for every character it is drawn in: one a side dropped and the other still draws
 *  with is taken from the first of `from` that has it. */
function withColours(s: SpriteBody, from: readonly SpriteBody[]): SpriteBody {
  const out = { ...s, palette: { ...s.palette } };
  const missing = (rows: string[][], own: Record<string, string> = {}) =>
    [...new Set(rows.flat().join(""))].filter(
      (ch) => ch !== TRANSPARENT && !(ch in out.palette) && !(ch in own),
    );
  for (const grid of gridsOf(s)) {
    for (const ch of missing(grid.frames)) {
      const had = from.find((b) => ch in b.palette);
      if (!had) continue;
      out.palette[ch] = had.palette[ch];
      if (had.materials?.[ch]) out.materials = { ...out.materials, [ch]: had.materials[ch] };
      for (const [name, own] of Object.entries(had.variants ?? {}))
        if (out.variants?.[name] && own[ch])
          out.variants = { ...out.variants, [name]: { ...out.variants[name], [ch]: own[ch] } };
    }
  }
  for (const grid of gridsOf(s)) {
    for (const [name, frames] of Object.entries(grid.decals ?? {})) {
      const had = from.find((b) => b.variants?.[name])?.variants?.[name] ?? {};
      const own = out.variants?.[name] ?? {};
      const more = missing(frames, own).filter((ch) => ch in had);
      const gained = Object.fromEntries(more.map((ch) => [ch, had[ch]]));
      if (more.length || !out.variants?.[name])
        out.variants = { ...out.variants, [name]: { ...own, ...gained } };
    }
  }
  return out;
}

/**
 * `made`, the art made anew, with what the hand changed between `base`, the art as it was made before,
 * and `hand`. Every node is settled by itself, and cell by cell where both changed its drawing. Or why
 * it cannot be: the hand gave a node another size or number of frames or slices, and it was drawn anew
 * too, so which cell was which is not known.
 */
export function rebase<T extends SpriteBody>(
  base: SpriteBody,
  hand: T,
  made: SpriteBody,
  options: RebaseOptions = {},
): { sprite: T; nodes: NodeRebase[] } | { why: string } {
  const resolve = options.resolve ?? NOTHING;
  const way = wayOf(hand);
  const [from, to] = [base, made].map((s) => recutSlices(s, way, resolve));
  for (const s of [from, to]) {
    if (wayOf(s) !== way)
      return { why: `its slices go another way now, and ${uncuttable(s, resolve)}` };
  }
  const nodes: NodeRebase[] = [];
  try {
    const sprite = rebased([], { base: from, hand, made: to }, options, nodes) as T;
    const some = (n: NodeRebase) =>
      n.kept ||
      n.off ||
      n.lost.length ||
      n.moved ||
      n.clashes.length ||
      n.values.length ||
      n.renamed.length;
    return { sprite, nodes: nodes.filter(some) };
  } catch (e) {
    if (e instanceof Unlike) return { why: e.message };
    throw e;
  }
}
