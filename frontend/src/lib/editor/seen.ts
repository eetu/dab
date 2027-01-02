import { depthOf, drawnFrom, type Side, sideOf, type SpriteFile } from "dab-core";

import type { FileCut } from "./state.svelte";
import { knownPart } from "./tree.svelte";

// A sprite in depth as it is looked at, and as its file has it. A file is cut one way, whichever
// side is drawn on: turned to look at, only the editor's copy is cut again.

/** A sprite drawn from `side`, and how its file has it. */
export type Seen = { sprite: SpriteFile; side: Side; cut: FileCut };

const namesOf = (s: SpriteFile) => [s.front, ...(s.slices ?? []).map((l) => l.name)];

/** The names back on the slices they were taken off, unless there are more or fewer now. */
function named(s: SpriteFile, names: FileCut["names"]): SpriteFile {
  if (!names.some(Boolean) || depthOf(s) !== names.length) return s;
  const [front, ...rest] = names;
  const slices = s.slices?.map((l, i) => (rest[i] ? { ...l, name: rest[i] } : l));
  return { ...s, ...(front && { front }), ...(slices && { slices }) };
}

/** What a file holds, from the side it is drawn from. */
export const seenAsFiled = (sprite: SpriteFile): Seen => {
  const side = sideOf(sprite);
  return { sprite, side, cut: { side, names: namesOf(sprite) } };
};

/** The same, looked at from `side`. */
export function seenFrom(is: Seen, side: Side): Seen {
  if (side === is.side) return is;
  const names = is.side === is.cut.side ? namesOf(is.sprite) : is.cut.names;
  const sprite = drawnFrom(is.sprite, side, is.side, knownPart);
  return {
    side,
    cut: { side: is.cut.side, names },
    sprite: side === is.cut.side ? named(sprite, names) : sprite,
  };
}
