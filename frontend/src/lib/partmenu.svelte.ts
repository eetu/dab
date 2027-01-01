import { isPartRef, nodeAt } from "dab-core";

import { ask } from "./dialog.svelte";
import {
  duplicatePart,
  editor,
  inlinePart,
  movePart,
  pathKey,
  removePart,
  removePickedParts,
  renamePart,
  resolvePart,
  usePartInstead,
} from "./editor.svelte";
import type { MenuItem } from "./menu.svelte";

export type PartFiles = {
  /** Writing a file is App's job: it holds the folder handle. */
  ondetach?: (path: string[]) => void;
  /** So is opening one: it owns the folder listing and the dirty guard. */
  onopensprite?: (name: string) => void;
};

/** One part's verbs, for every row that stands for it. Renaming is here rather than a field on the
 *  row: it is rare, and a text input per part is a lot of row for it. */
export function partItems(path: string[], { ondetach, onopensprite }: PartFiles): MenuItem[] {
  const name = path.at(-1)!;
  const siblings = nodeAt(editor.sprite, path.slice(0, -1))?.parts ?? [];
  const i = siblings.findIndex((p) => p.name === name);
  const part = siblings[i];
  const use = part && isPartRef(part) ? part.use : null;
  // Picked with others, the row's menu leads with what applies to all of
  // them — the same set the arrows and a drag on the canvas move.
  const many = editor.picked.length > 1 && editor.picked.includes(pathKey(path));
  return [
    ...(many
      ? [
          {
            label: `Remove the ${editor.picked.length} picked`,
            hint: editor.picked.map((k) => k.split("/").at(-1)).join(", "),
            danger: true,
            run: removePickedParts,
          } satisfies MenuItem,
          { kind: "separator" } satisfies MenuItem,
        ]
      : []),
    // A borrowed part is a window onto another document. You cannot edit it
    // through the window — the undo stack holds one sprite — so the offers
    // are: go there, look through a different window, or take your own copy.
    ...(use
      ? [
          ...(onopensprite
            ? [
                {
                  label: `Open ${use}`,
                  run: () => onopensprite(use),
                } satisfies MenuItem,
              ]
            : []),
          {
            label: "Draw a different sprite…",
            hint: `now ${use}`,
            run: async () => {
              const to = await ask({
                title: `What should ${name} draw?`,
                label: "Sprite",
                value: use,
                note: "The name of a sprite in this folder.",
                confirm: "Point it there",
              });
              const pick = to?.trim();
              if (!pick) return;
              if (!resolvePart(pick)) {
                editor.status = `${pick} is not in this folder`;
                editor.statusBad = true;
                return;
              }
              usePartInstead(path, pick);
            },
          } satisfies MenuItem,
          {
            label: "Stop borrowing, keep the pixels",
            run: () => inlinePart(path),
          } satisfies MenuItem,
          { kind: "separator" as const },
        ]
      : []),
    {
      label: "Rename…",
      run: async () => {
        const to = await ask({
          title: "Rename part",
          label: "Name",
          value: name,
          note: "A game finds the part by this name.",
          confirm: "Rename",
        });
        if (to) renamePart(path, to);
      },
    },
    { kind: "separator" },
    {
      label: "Draw earlier",
      disabled: i <= 0,
      run: () => movePart(path, i - 1),
    },
    {
      label: "Draw later",
      disabled: i >= siblings.length - 1,
      run: () => movePart(path, i + 1),
    },
    { kind: "separator" },
    ...(ondetach && part && !isPartRef(part)
      ? [
          {
            label: "Detach to sprite…",
            run: () => ondetach(path),
          } satisfies MenuItem,
        ]
      : []),
    { label: "Duplicate", run: () => duplicatePart(path) },
    { label: "Remove", danger: true, run: () => removePart(path) },
  ];
}
