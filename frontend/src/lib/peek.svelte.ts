// The palette's own colours, slid out over the variant's for as long as a key or a button is held.

export const peek = $state({ on: false });

/** The key that holds it, by `code`: what it types may change before it is let go. */
let held = "";

export function startPeek(code = "") {
  held = code;
  peek.on = true;
}

export function endPeek() {
  held = "";
  peek.on = false;
}

/** A key let go. */
export const peekKeyUp = (e: KeyboardEvent) => {
  if (held && e.code === held) endPeek();
};
