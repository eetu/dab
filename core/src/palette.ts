import { mapAllGrids } from "./decals.ts";
import { isPaletteKey, MATERIAL, type SpriteBody, TRANSPARENT } from "./format.ts";
import { patch } from "./patch.ts";

/** Characters a sprite may use, in a stable order, skipping the taken ones. */
export const PALETTE_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+*=#@%&$";

/** Every character that is a colour here: the palette's, and those of one variant alone. */
export const allChars = (s: SpriteBody): Set<string> =>
  new Set([s.palette, ...Object.values(s.variants ?? {})].flatMap((of) => Object.keys(of)));

export function nextFreeChar(s: SpriteBody): string | null {
  const taken = allChars(s).add(TRANSPARENT);
  for (const ch of PALETTE_CHARS) if (!taken.has(ch)) return ch;
  return null;
}

export function addColour<T extends SpriteBody>(s: T, hex: string): T {
  const ch = nextFreeChar(s);
  if (!ch) return s;
  return patch(s, { palette: { ...s.palette, [ch]: hex } });
}

/** A colour for `variant` alone, on the next free character: one for its decals. */
export function addOwnColour<T extends SpriteBody>(s: T, variant: string, hex: string): T {
  const ch = nextFreeChar(s);
  if (!ch) return s;
  const own = { ...s.variants?.[variant], [ch]: hex };
  return patch(s, { variants: { ...s.variants, [variant]: own } });
}

/** Rewrite every variant's character → colour entries, keeping their order: a
 *  palette edit that drops or renames a character has to reach in here too. */
const mapVariants = (
  s: SpriteBody,
  fn: (entry: [string, string]) => [string, string] | null,
): SpriteBody["variants"] =>
  s.variants &&
  Object.fromEntries(
    Object.entries(s.variants).map(([name, colours]) => [
      name,
      Object.fromEntries(
        Object.entries(colours).flatMap((e) => {
          const kept = fn(e);
          return kept ? [kept] : [];
        }),
      ),
    ]),
  );

/** The materials with `from` dropped (`to` null) or moved to `to`, in their order; none left,
 *  none at all. A material may only name a character that is a colour here. */
const mapMaterials = (s: SpriteBody, from: string, to: string | null) => {
  if (!s.materials) return undefined;
  const entries = Object.entries(s.materials).flatMap(([ch, m]) =>
    ch !== from ? [[ch, m]] : to ? [[to, m]] : [],
  );
  return entries.length ? Object.fromEntries(entries) : undefined;
};

/**
 * Drop a colour and erase every pixel that used it.
 *
 * The alternative — leaving the character in place with no colour — produces a
 * file that fails validation the moment it is reloaded, which is a worse
 * surprise than losing the pixels you asked to drop.
 */
export function removeColour<T extends SpriteBody>(s: T, ch: string): T {
  const palette = { ...s.palette };
  delete palette[ch];
  const erase = (frames: string[][]) =>
    frames.map((f) => f.map((row) => row.split(ch).join(TRANSPARENT)));
  const variants = mapVariants(s, (e) => (e[0] === ch ? null : e));
  const materials = mapMaterials(s, ch, null);
  return patch(mapAllGrids(s, erase), { palette, variants, materials });
}

/** Every pixel of `from` drawn in `to` instead, on every frame, slice and decal: a colour of the palette,
 *  or transparent. `from` stays in the palette. */
export function replaceColour<T extends SpriteBody>(s: T, from: string, to: string): T {
  if (from === to || from === TRANSPARENT || !(to === TRANSPARENT || to in s.palette)) return s;
  if (!usedChars(s).has(from)) return s;
  return mapAllGrids(s, (frames) => frames.map((f) => f.map((row) => row.split(from).join(to))));
}

/** Move a colour to a different character, rewriting every pixel that used it. */
export function renameChar<T extends SpriteBody>(s: T, from: string, to: string): T {
  if (from === to || !isPaletteKey(to) || allChars(s).has(to)) return s;
  const palette: Record<string, string> = {};
  for (const [ch, hex] of Object.entries(s.palette)) palette[ch === from ? to : ch] = hex;
  const rename = (frames: string[][]) =>
    frames.map((f) => f.map((row) => row.split(from).join(to)));
  const variants = mapVariants(s, ([ch, hex]) => [ch === from ? to : ch, hex]);
  const materials = mapMaterials(s, from, to);
  return patch(mapAllGrids(s, rename), { palette, variants, materials });
}

export const setColour = <T extends SpriteBody>(s: T, ch: string, hex: string): T =>
  patch(s, { palette: { ...s.palette, [ch]: hex } });

/** What character `ch` is made of, by name, or made of nothing in particular (`null`). Unchanged
 *  for a character that is no colour here or a name that is not a lowercase word. */
export function setMaterial<T extends SpriteBody>(s: T, ch: string, name: string | null): T {
  if (!allChars(s).has(ch) || (name !== null && !MATERIAL.test(name))) return s;
  const rest = Object.entries(s.materials ?? {}).filter(([c]) => c !== ch);
  // In the palette's order, so the file reads as the swatches do.
  const named = name === null ? rest : [...rest, [ch, name] as [string, string]];
  const order = [...allChars(s)];
  named.sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
  return patch(s, { materials: named.length ? Object.fromEntries(named) : undefined });
}

/**
 * Move a colour to a different place in the palette.
 *
 * The map's order is the order the editor lists swatches in AND the order
 * `toJson` writes them in, so this is an edit to the document rather than a
 * view preference — a palette grouped light-to-dark stays that way in the file
 * and in the diff.
 */
export function movePaletteChar<T extends SpriteBody>(s: T, ch: string, to: number): T {
  const chars = Object.keys(s.palette);
  const from = chars.indexOf(ch);
  if (from < 0 || from === to || to < 0 || to >= chars.length) return s;
  const next = [...chars];
  next.splice(from, 1);
  next.splice(to, 0, ch);
  return patch(s, { palette: Object.fromEntries(next.map((c) => [c, s.palette[c]])) });
}

/** Palette entries no frame uses — the editor offers to sweep these up. A part
 *  has its own palette, so this is one node's question and not the tree's; a slice
 *  shares the sprite's, so a colour only a slice uses is in use, as is one only a
 *  variant's decals do. */
export function unusedChars(s: SpriteBody): string[] {
  const used = usedChars(s);
  return Object.keys(s.palette).filter((ch) => !used.has(ch));
}

function usedChars(s: SpriteBody): Set<string> {
  const used = new Set<string>();
  for (const grid of [s, ...(s.slices ?? [])])
    for (const frames of [grid.frames, ...Object.values(grid.decals ?? {})])
      for (const f of frames) for (const row of f) for (const ch of row) used.add(ch);
  return used;
}

/**
 * Colours from a palette file, in its order: Lospec's `.hex` (one `RRGGBB` a
 * line, `#` optional) or GIMP's `.gpl` (`R G B name` a line, after a header).
 * Eight hex digits are read as `RRGGBBAA`, which is what this format writes
 * when a colour has alpha. Lines that are not colours — headers, comments,
 * blanks — are skipped rather than refused: these files are hand-edited.
 */
export function readPaletteFile(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const hex = /^#?([0-9a-f]{6}(?:[0-9a-f]{2})?)$/i.exec(line);
    if (hex) {
      out.push(`#${hex[1].toLowerCase()}`);
      continue;
    }
    const gpl = /^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s|$)/.exec(line);
    if (gpl) {
      const [r, g, b] = gpl.slice(1, 4).map((v) => Math.min(255, Number(v)));
      out.push(`#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`);
    }
  }
  return out;
}

/** A palette as a file another tool can read. `.gpl` has no alpha, so a
 *  see-through colour is written as its colour; `.hex` keeps the digits. */
export function writePaletteFile(
  palette: Record<string, string>,
  format: "hex" | "gpl",
  name: string,
): string {
  const entries = Object.entries(palette);
  if (format === "hex") return entries.map(([, c]) => c.slice(1)).join("\n") + "\n";
  const rows = entries.map(([ch, c]) => {
    const [r, g, b] = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));
    return `${String(r).padStart(3)} ${String(g).padStart(3)} ${String(b).padStart(3)}\t${ch}`;
  });
  return `GIMP Palette\nName: ${name}\nColumns: 8\n#\n${rows.join("\n")}\n`;
}

/**
 * Add colours, each on the next free character. One the palette already has
 * is skipped — two characters for one colour is the drift the bundle tools
 * exist to end — and so is everything past the last free character.
 */
export function addColours<T extends SpriteBody>(
  s: T,
  hexes: readonly string[],
): { sprite: T; added: string[]; skipped: number } {
  const have = new Set(Object.values(s.palette).map((c) => c.toLowerCase()));
  let next = s;
  const added: string[] = [];
  for (const hex of hexes) {
    const c = hex.toLowerCase();
    if (have.has(c)) continue;
    const ch = nextFreeChar(next);
    if (!ch) break;
    next = patch(next, { palette: { ...next.palette, [ch]: c } });
    have.add(c);
    added.push(ch);
  }
  return { sprite: next, added, skipped: hexes.length - added.length };
}
