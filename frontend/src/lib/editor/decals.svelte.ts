import {
  addOwnColour as addOwnColourTo,
  clearDecals as clearDecalsIn,
  cyclesOf,
  decalCount,
  decalRows,
  dropVariantColour,
  ownChars,
  rowsIn,
  TRANSPARENT,
} from "dab-core";

import { cycleShowing, handVariant } from "./cycles.svelte";
import { commitColours } from "./history.svelte";
import { dropInks, takeInk } from "./inks";
import { dropFloat } from "./selection.svelte";
import { editor } from "./state.svelte";
import { activeNode, activeRef, decalsNow, frameNow, readOnly } from "./tree.svelte";

// Decals in hand: with a variant shown, what the tools draw can go on that variant alone, over the
// drawing every variant shares. The tools do not know it. What they read and write by, in
// tree.svelte.ts, is the decals then, and what is under them stays as it is.

/** Why there are no decals to draw now, or null. */
export const noDecals = (): string | null =>
  activeRef()
    ? readOnly()
    : handVariant()
      ? null
      : cycleShowing()
        ? "a colour cycle has no decals"
        : "decals belong to a variant: show one first";

/** Another variant shown, the drawing that all of them share is in hand again, and stays so when the
 *  first is back. */
export function letGoOfDecals() {
  if (editor.decals !== null && editor.decals !== editor.variant) editor.decals = null;
}

/** Draw on the shown variant alone, or on what all of them share. A block on the move is put down
 *  first: it was lifted from the other. */
export function drawDecals(on: boolean) {
  if (on === (decalsNow() !== null)) return;
  const why = on ? noDecals() : null;
  editor.statusBad = !!why;
  if (why) {
    editor.status = why;
    return;
  }
  dropFloat();
  // That they are drawn is said for as long as it is so, by the status bar itself.
  editor.status = on ? "" : `drawing in every variant, not only in ${editor.decals}`;
  editor.decals = on ? editor.variant : null;
}

/** Why what is drawn on now has no colour for a character, or null: a variant's own colours are for
 *  its decals alone. */
export function strange(ch: string): string | null {
  const { palette, variants } = activeNode();
  const over = decalsNow();
  if (ch === TRANSPARENT || ch in palette || (over && ch in (variants?.[over] ?? {}))) return null;
  const whose = Object.keys(variants ?? {}).find((name) => ch in variants![name]);
  return whose ? `${ch} is a colour of ${whose} alone: draw only in ${whose} to use it` : null;
}

/** The colours of the shown variant alone. */
export function ownColours(): { ch: string; hex: string }[] {
  const look = handVariant();
  const node = activeNode();
  return look ? ownChars(node, look).map((ch) => ({ ch, hex: node.variants![look][ch] })) : [];
}

/** Paint with a colour of the shown variant's own, which only its decals can have. */
export function pickOwn(ch: string, second?: boolean) {
  drawDecals(true);
  takeInk(ch, second);
}

/** One more colour for the shown variant alone, and paint with it. */
export function addOwnColour(hex: string) {
  const look = handVariant();
  if (!look) return;
  const had = ownChars(activeNode(), look);
  commitColours((n) => addOwnColourTo(n, look, hex));
  const added = ownChars(activeNode(), look).find((ch) => !had.includes(ch));
  if (added) pickOwn(added);
}

/** A colour of the shown variant's own gone, with the decals drawn in it. */
export function removeOwnColour(ch: string) {
  const look = handVariant();
  if (!look) return;
  commitColours((n) => dropVariantColour(n, look, ch));
  dropInks((gone) => gone === ch);
}

/** The decals of a variant rubbed out, on every slice and frame. */
export function clearDecals(variant: string) {
  const n = decalCount(activeNode(), variant);
  if (!n) return;
  dropFloat();
  commitColours((s) => clearDecalsIn(s, variant));
  editor.status = `${variant} has no decals now`;
}

/** Whether a variant could have decals: a cycle's phase is worked out from the palette. */
export const takesDecals = (variant: string): boolean =>
  !cyclesOf(activeNode()).some((c) => c.phases.includes(variant));

/** How many cells of this frame the shown variant's decals have in a colour. */
export function decalsIn(ch: string): number {
  const look = handVariant();
  if (!look) return 0;
  return decalRows(activeNode(), look, frameNow()).join("").split(ch).length - 1;
}

/** Whether the shown variant has a decal there, over what is drawn. */
export function isUnderDecal(x: number, y: number): boolean {
  const look = handVariant();
  if (!look || decalsNow()) return false;
  const ch = decalRows(activeNode(), look, frameNow())[y]?.[x] ?? TRANSPARENT;
  return ch !== TRANSPARENT && (activeNode().frames[frameNow()][y]?.[x] ?? ".") !== TRANSPARENT;
}

/** The frame in hand as it is seen: in the shown variant, its decals on it. */
export const rowsShown = (): string[] => rowsIn(activeNode(), frameNow(), handVariant());
