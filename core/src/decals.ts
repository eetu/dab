import { blankFrame, isPartBody, type Slice, type SpriteBody, TRANSPARENT } from "./format.ts";
import { patch } from "./patch.ts";

// Decals: what one variant alone has on it, such as rust, lettering or a stripe. They are cells of
// the variant's own, laid on the drawing when it is shown in that variant, so the drawing itself
// has nothing of them, nor its palette their colours. They colour what is drawn and never add to
// it: whatever reads a thing's shape finds the same one in every variant.

/** What has frames, and decals on them: a body, or a slice of one. */
type Grids = Pick<SpriteBody, "frames" | "decals">;
type Decals = NonNullable<SpriteBody["decals"]>;

const isBlank = (rows: readonly string[]) => rows.every((row) => !/[^.]/.test(row));

/** Decals as a file has them: a frame with none is no rows, a variant with none is not named. */
const tidied = (decals: Decals): Decals | undefined => {
  const some = Object.entries(decals).flatMap(([name, frames]) =>
    frames.every(isBlank) ? [] : [[name, frames.map((rows) => (isBlank(rows) ? [] : rows))]],
  );
  return some.length ? (Object.fromEntries(some) as Decals) : undefined;
};

/** The same with other decals. With none it says so, or a `patch` would keep the ones there were. */
const having = <G extends Grids>(grids: G, decals: Decals): G => {
  const next = tidied(decals);
  return next || grids.decals ? { ...grids, decals: next } : grids;
};

/** The frames of `grids`, and the decals on them, put through `fn`. */
export const mapGrids = <G extends Grids>(
  grids: G,
  fn: (frames: string[][], variant: string | null) => string[][],
): G => {
  const next = { ...grids, frames: fn(grids.frames, null) };
  return grids.decals ? having(next, mapDecals(grids.decals, fn)) : next;
};

const mapDecals = (decals: Decals, fn: (frames: string[][], variant: string) => string[][]) =>
  Object.fromEntries(Object.entries(decals).map(([name, frames]) => [name, fn(frames, name)]));

/** The same of a sprite and its slices. */
export const mapAllGrids = <T extends SpriteBody>(
  s: T,
  fn: (frames: string[][], variant: string | null) => string[][],
): T => {
  const next = mapGrids(s, fn);
  return s.slices ? patch(next, { slices: s.slices.map((l) => mapGrids(l, fn)) }) : next;
};

/** Decals in step with frames put in another order: each the index it had, or null for a new one. */
export const orderDecals = <G extends Grids>(grids: G, order: readonly (number | null)[]): G =>
  grids.decals
    ? having(
        grids,
        mapDecals(grids.decals, (frames) => order.map((i) => (i === null ? [] : frames[i]))),
      )
    : grids;

/** `over` laid on `rows`, where there is something to lay it on. */
const laidOn = (rows: string[], over: readonly string[]): string[] =>
  rows.map((row, y) => {
    const own = over[y] ?? "";
    if (!/[^.]/.test(own)) return row;
    let out = "";
    for (let x = 0; x < row.length; x++)
      out += row[x] !== TRANSPARENT && (own[x] ?? TRANSPARENT) !== TRANSPARENT ? own[x] : row[x];
    return out;
  });

/** A frame's rows as they are in `variant`: the drawing, with that variant's decals on it. What a
 *  cell of them paints as is `cellColour`'s to say. */
export function rowsIn(grids: Grids, frame: number, variant?: string | null): string[] {
  const at = grids.frames[frame] ? frame : 0;
  const rows = grids.frames[at] ?? [];
  const over = variant ? grids.decals?.[variant]?.[at] : undefined;
  return over?.length ? laidOn(rows, over) : rows;
}

/** `s` as it is in `variant` alone: its colours the palette, its decals drawn in. For a reader that
 *  knows nothing of variants. */
export function inVariant<T extends SpriteBody>(s: T, variant: string | null | undefined): T {
  const own = (variant && s.variants?.[variant]) || {};
  const worn = <G extends Grids>(grids: G): G => {
    const { decals: _, ...rest } = grids;
    return { ...rest, frames: grids.frames.map((_, f) => rowsIn(grids, f, variant)) } as G;
  };
  const { variants: _, ...rest } = worn(s);
  return {
    ...rest,
    palette: { ...s.palette, ...own },
    ...(s.slices && { slices: s.slices.map(worn) }),
    ...(s.parts && {
      parts: s.parts.map((p) => (isPartBody(p) ? inVariant(p, variant) : p)),
    }),
  } as T;
}

const blanks = new Map<string, string[]>();
/** A frame with nothing in it, the same one every time for a size. */
const blankOf = ({ w, h }: Pick<SpriteBody, "w" | "h">): string[] => {
  const size = `${w}×${h}`;
  const rows = blanks.get(size) ?? blankFrame(w, h);
  blanks.set(size, rows);
  return rows;
};

/** A frame of `variant`'s decals, as rows of the drawing's size. */
export const decalRows = (s: SpriteBody, variant: string, frame: number): string[] => {
  const rows = s.decals?.[variant]?.[frame];
  return rows?.length ? rows : blankOf(s);
};

/** `s` with the decals of `variant` for its drawing, and that variant's colours its palette: what
 *  a tool draws on to change them. `withDecals` puts them back. */
export function decalsOf<T extends SpriteBody>(s: T, variant: string): T {
  const own = <G extends Grids>(grids: G): G => ({
    ...grids,
    frames: grids.frames.map((_, f) => {
      const rows = grids.decals?.[variant]?.[f];
      return rows?.length ? rows : blankOf(s);
    }),
  });
  return patch(own(s), {
    palette: { ...s.palette, ...s.variants?.[variant] },
    ...(s.slices && { slices: s.slices.map(own) }),
  });
}

/** `frames` as the decals of `variant` on `grids`. What lies where nothing is drawn goes, having
 *  nothing to be on. */
const lay = <G extends Grids>(grids: G, variant: string, frames: readonly string[][]): G =>
  having(grids, {
    ...grids.decals,
    [variant]: grids.frames.map((rows, f) =>
      (frames[f] ?? []).map((row, y) =>
        isBlank([row])
          ? row
          : [...row].map((ch, x) => (rows[y][x] === TRANSPARENT ? TRANSPARENT : ch)).join(""),
      ),
    ),
  });

/** The variants of `s`, `variant` one of them. */
const named = (s: SpriteBody, variant: string) =>
  s.variants?.[variant] ? s.variants : { ...s.variants, [variant]: {} };

/** `s` with those rows for a frame of `variant`'s decals, a variant it gets if it had none by that
 *  name. */
export const withDecalRows = <T extends SpriteBody>(
  s: T,
  variant: string,
  frame: number,
  rows: string[],
): T => {
  const frames = s.frames.map((_, f) => (f === frame ? rows : (s.decals?.[variant]?.[f] ?? [])));
  return patch(lay(s, variant, frames), { variants: named(s, variant) });
};

/** `s` with what `drawn` (a `decalsOf` it, drawn on) has for the decals of `variant`. */
export function withDecals<T extends SpriteBody>(s: T, variant: string, drawn: SpriteBody): T {
  return patch(lay(s, variant, drawn.frames), {
    variants: named(s, variant),
    ...(s.slices && {
      slices: s.slices.map((l, i) => lay(l, variant, drawn.slices?.[i]?.frames ?? [])),
    }),
  });
}

/** Every grid of `s` with decals on it, or that could have them. */
const gridsOf = (s: SpriteBody): Grids[] => [s, ...(s.slices ?? [])];

/** The variants with decals, on any slice. */
export const decalNames = (s: SpriteBody): string[] => [
  ...new Set(gridsOf(s).flatMap((g) => Object.keys(g.decals ?? {}))),
];

/** A grid of those frames with those decals on them. */
export const withGrids = (frames: string[][], decals: Decals): Slice => having({ frames }, decals);

/** How many cells of `variant`'s own a sprite has, in all its slices and frames. */
export const decalCount = (s: SpriteBody, variant: string): number =>
  gridsOf(s)
    .flatMap((g) => g.decals?.[variant] ?? [])
    .flat()
    .reduce((n, row) => n + row.replaceAll(TRANSPARENT, "").length, 0);

/** The characters that are colours of `variant` alone: the palette has none by that name. */
export const ownChars = (s: SpriteBody, variant: string): string[] =>
  Object.keys(s.variants?.[variant] ?? {}).filter((ch) => !(ch in s.palette));

/** The characters `variant`'s decals are drawn in. */
export const decalChars = (s: SpriteBody, variant: string): Set<string> =>
  new Set(gridsOf(s).flatMap((g) => [...(g.decals?.[variant] ?? []).flat().join("")]));

/** The decals of `variant`, all rubbed out. */
export const clearDecals = <T extends SpriteBody>(s: T, variant: string): T =>
  renamed(s, (name) => (name === variant ? null : name));

/** The decals of every variant under the name `to` gives it; null, without them. */
const renamed = <T extends SpriteBody>(s: T, to: (name: string) => string | null): T => {
  const of = <G extends Grids>(grids: G): G =>
    grids.decals
      ? having(
          grids,
          Object.fromEntries(
            Object.entries(grids.decals).flatMap(([name, frames]) => {
              const next = to(name);
              return next === null ? [] : [[next, frames]];
            }),
          ),
        )
      : grids;
  const next = of(s);
  return s.slices ? patch(next, { slices: s.slices.map(of) }) : next;
};

/** A variant under another name, in its place among them. As it is if that one is taken. */
export function renameVariant<T extends SpriteBody>(s: T, from: string, to: string): T {
  if (!s.variants?.[from] || !to || from === to || s.variants[to]) return s;
  const variants = Object.fromEntries(
    Object.entries(s.variants).map(([name, v]) => [name === from ? to : name, v]),
  );
  return patch(
    renamed(s, (name) => (name === from ? to : name)),
    { variants },
  );
}

/** A variant gone, with its decals. */
export function removeVariant<T extends SpriteBody>(s: T, name: string): T {
  if (!s.variants?.[name]) return s;
  const { [name]: _, ...variants } = s.variants;
  return patch(clearDecals(s, name), {
    variants: Object.keys(variants).length ? variants : undefined,
  });
}

/** A variant once more, as `to`: its colours and its decals. */
export function copyVariant<T extends SpriteBody>(s: T, name: string, to: string): T {
  const own = s.variants?.[name];
  if (!own || !to || s.variants?.[to]) return s;
  const of = <G extends Grids>(grids: G): G =>
    grids.decals?.[name] ? having(grids, { ...grids.decals, [to]: grids.decals[name] }) : grids;
  return patch(of(s), {
    variants: { ...s.variants, [to]: { ...own } },
    ...(s.slices && { slices: s.slices.map(of) }),
  });
}

/** A colour of a variant dropped: the palette's shows again, or, where that has none by this name,
 *  the decals drawn in it go too. */
export function dropVariantColour<T extends SpriteBody>(s: T, variant: string, ch: string): T {
  const { [ch]: was, ...rest } = s.variants?.[variant] ?? {};
  if (!was) return s;
  const next = patch(s, { variants: { ...s.variants, [variant]: rest } });
  if (ch in s.palette) return next;
  return mapAllGrids(next, (frames, name) =>
    name === variant
      ? frames.map((rows) => rows.map((row) => row.replaceAll(ch, TRANSPARENT)))
      : frames,
  );
}
