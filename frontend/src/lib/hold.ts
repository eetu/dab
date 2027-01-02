import { editor, setTool, type Tool } from "./editor.svelte";

// A tool's key tapped takes the tool up. Held, it lends the tool: the one in hand before comes back
// when the key is let go, if the lent one was used. So one fill needs no way back to the pencil.

/** How long a key is down, in ms, before it counts as held: a quick tap can still be down at the
 *  press that follows it. */
const HELD = 200;

let lent: { code: string; was: Tool; since: number; used: boolean; over: boolean } | null = null;

/** The key `code` has taken up a tool, in place of `was`. */
export function toolTaken(code: string, was: Tool) {
  lent =
    was === editor.tool ? null : { code, was, since: performance.now(), used: false, over: false };
}

/** A press on the canvas with whatever tool is in hand. */
export function toolUsed() {
  if (lent) lent.used = true;
}

/** That press has ended, which is what a key let go in the middle of it waits for. */
export function toolDone() {
  if (lent?.over) giveBack();
}

/** A key let go; `busy` while a press goes on. */
export function toolKeyUp(code: string, busy: boolean) {
  if (!lent || lent.code !== code) return;
  if (performance.now() - lent.since < HELD) return forgetLent();
  lent.over = true;
  if (!busy) giveBack();
}

/** The window has lost the keys, and will not hear of this one. */
export function forgetLent() {
  lent = null;
}

function giveBack() {
  const { was, used } = lent!;
  lent = null;
  if (used) setTool(was);
}
