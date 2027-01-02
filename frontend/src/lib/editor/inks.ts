import { TRANSPARENT } from "dab-core";

import { editor } from "./state.svelte";

// The two colours in hand. The first is what every tool draws with, and the second what it draws
// with while ⌘ is held (`editor.second`), until the two are swapped.

/** What a press draws with now. */
export const inkNow = (): string => (editor.second ? editor.ink2 : editor.ink);

/** Take a colour up, as the first or the second: unsaid, the one that draws now. */
export function takeInk(ch: string, second = editor.second) {
  if (second) editor.ink2 = ch;
  else editor.ink = ch;
}

export function swapInks() {
  [editor.ink, editor.ink2] = [editor.ink2, editor.ink];
}

/** Characters gone from the palette are in hand no more: `next` is the first then. */
export function dropInks(gone: (ch: string) => boolean, next: string = TRANSPARENT) {
  if (editor.ink !== TRANSPARENT && gone(editor.ink)) editor.ink = next;
  if (editor.ink2 !== TRANSPARENT && gone(editor.ink2)) editor.ink2 = TRANSPARENT;
}

/** A character of the palette called another. */
export function renameInks(from: string, to: string) {
  if (editor.ink === from) editor.ink = to;
  if (editor.ink2 === from) editor.ink2 = to;
}
