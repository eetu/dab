import { isPartRef, nodeAt, type SpriteBody, withNode } from "dab-core";

import { handVariant } from "./cycles.svelte";
import { commitColours } from "./history.svelte";
import { setColour } from "./palette.svelte";
import { editor } from "./state.svelte";
import { activeNode, blocked, colourPath } from "./tree.svelte";

// A variant is alternate colours for some of the palette's characters, so one
// drawing can be recoloured without being redrawn. It overrides what it names and
// inherits the rest — which is why recolouring a two-tone sign means naming two
// colours, not repainting it.

/** Replace the whole variant map, dropping it entirely when it empties. */
function setVariants(variants: Record<string, Record<string, string>>) {
  const names = Object.keys(variants);
  commitColours((n) => ({ ...n, variants: names.length ? variants : undefined }));
  // Keep the preview on something that still exists. A variant name is matched
  // across nodes, so this only clears when the ACTIVE node was the last to have
  // it — another part may still be drawn in a colourway of the same name.
  if (editor.variant && !names.includes(editor.variant) && !anyNodeHasVariant(editor.variant)) {
    editor.variant = null;
  }
}

/** Whether anything in the assembly still offers a look by this name. */
function anyNodeHasVariant(name: string): boolean {
  const walk = (n: SpriteBody): boolean =>
    !!n.variants?.[name] || (n.parts ?? []).some((p) => !isPartRef(p) && walk(p));
  return walk(editor.sprite);
}

/** Start a variant with no colours of its own, so what is never changed in it keeps following the
 *  palette. */
export function addVariant(name: string) {
  const key = name.trim();
  const node = activeNode();
  if (!key || node.variants?.[key]) return;
  setVariants({ ...(node.variants ?? {}), [key]: {} });
  editor.variant = key;
}

export function renameVariant(from: string, to: string) {
  const key = to.trim();
  const existing = activeNode().variants;
  if (!key || key === from || !existing?.[from]) return;
  if (existing[key]) {
    editor.status = `there is already a variant called ${key}`;
    editor.statusBad = true;
    return;
  }
  // Read the selection BEFORE the write: setVariants drops a selection whose name
  // has gone, and under a rename the old name always has.
  const wasShowing = editor.variant === from;
  // Rebuilt in order rather than deleted and re-added: the map's order is the
  // order the editor and a consumer list them in.
  setVariants(
    Object.fromEntries(Object.entries(existing).map(([k, v]) => (k === from ? [key, v] : [k, v]))),
  );
  if (wasShowing) editor.variant = key;
}

export function removeVariant(name: string) {
  const existing = activeNode().variants;
  if (!existing?.[name]) return;
  setVariants(Object.fromEntries(Object.entries(existing).filter(([k]) => k !== name)));
}

/** A copy to diverge from — the usual way a third colourway starts is as a
 *  tweak to the second. */
export function duplicateVariant(name: string) {
  const existing = activeNode().variants;
  const source = existing?.[name];
  if (!source) return;
  let copy = `${name} 2`;
  for (let i = 3; existing[copy]; i++) copy = `${name} ${i}`;
  setVariants({ ...existing, [copy]: { ...source } });
  editor.variant = copy;
}

/** Set one character's colour inside a variant, which a node that has none by that name gets with
 *  it. `fresh` as in `setColour`: a picker streams values through a sweep, and only the first may
 *  open an undo entry. */
export function setVariantColour(name: string, ch: string, hex: string, fresh = true) {
  if (blocked()) return;
  const edit = (n: SpriteBody) => ({
    ...n,
    variants: { ...n.variants, [name]: { ...n.variants?.[name], [ch]: hex } },
  });
  if (!fresh) {
    editor.sprite = withNode(editor.sprite, colourPath(), edit);
    editor.dirty = true;
    return;
  }
  const had = nodeAt(editor.sprite, colourPath())?.variants?.[name];
  commitColours(edit);
  if (!had) {
    const where = colourPath().at(-1) ?? editor.sprite.name;
    editor.status = `${where} now has a variant ${name}`;
  } else if (!(ch in had)) editor.status = `${ch} has its own colour in ${name}`;
}

/** Set a colour where the palette panel has it from: the variant it shows, or the palette. */
export function recolour(variant: string | null, ch: string, hex: string, fresh = true) {
  if (variant) setVariantColour(variant, ch, hex, fresh);
  else setColour(ch, hex, fresh);
}

/** Drop a character from a variant, so it falls back to the palette's colour. */
export function clearVariantColour(name: string, ch: string) {
  const existing = activeNode().variants?.[name];
  if (!existing || !(ch in existing) || blocked()) return;
  const next = { ...existing };
  delete next[ch];
  setVariants({ ...activeNode().variants, [name]: next });
  editor.status = `${ch} is the palette's colour again`;
}

const same = (a: string, b: string | undefined) => a.toLowerCase() === b?.toLowerCase();

/** The characters the shown variant gives another colour than the palette's: what there is to
 *  compare. */
export function changedChars(): string[] {
  const name = handVariant();
  const { palette, variants } = activeNode();
  return Object.entries((name && variants?.[name]) || {})
    .filter(([ch, hex]) => !same(hex, palette[ch]))
    .map(([ch]) => ch);
}

/** The characters a variant gives the colour the palette has anyway. */
export function matchingChars(name: string): string[] {
  const { palette, variants } = activeNode();
  return Object.entries(variants?.[name] ?? {})
    .filter(([ch, hex]) => same(hex, palette[ch]))
    .map(([ch]) => ch);
}

/** Drop those, so that they follow the palette from here on. */
export function dropMatching(name: string) {
  const drop = matchingChars(name);
  if (!drop.length || blocked()) return;
  const { variants } = activeNode();
  const left = Object.entries(variants![name]).filter(([ch]) => !drop.includes(ch));
  setVariants({ ...variants, [name]: Object.fromEntries(left) });
}
