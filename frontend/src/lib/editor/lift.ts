import {
  allCells,
  flipRows,
  type MirrorImage,
  readStamp,
  setPixels,
  type Stamp,
  stampCells,
  stampRows,
  TRANSPARENT,
} from "dab-core";

import { imageAt, imagesNow, mirrorNode } from "./halves";
import { type Block, gives, type Pick } from "./selection.svelte";
import { editor } from "./state.svelte";
import { type Grid, gridAt, gridsNow, pathKey } from "./tree.svelte";

// Cells lifted out of a grid as a block, and put down on it again: what moving, pasting, flipping
// and turning are made of. Selected through the slices there is a block for each, and with the
// mirror on one for each of its images, which goes the other way as the first is moved. An image
// that is lifted from has its own cells, not a copy: lettering that is on one side alone stays.

/** What is out of the grids, and the grids without it. */
export type Lifted = { blocks: Block[]; bases: Grid[] };

const key = (x: number, y: number) => `${x},${y}`;

/** A grid without what it gives up of those cells. */
const without = (rows: string[], picks: readonly Pick[]) =>
  setPixels(rows, cellsOf(picks.filter((p) => gives(rows, p))), TRANSPARENT);

/** What a grid gives up of those cells, the ones it keeps left empty: as big a block, and lying the
 *  same, whichever grid it is out of. */
export const stampOf = (rows: string[], picks: readonly Pick[]) =>
  readStamp(
    setPixels(rows, cellsOf(picks.filter((p) => !gives(rows, p))), TRANSPARENT),
    cellsOf(picks),
  );

const cellsOf = (picks: readonly Pick[]) => picks.map(([x, y]) => [x, y] as const);

export const cornerOf = (picks: readonly Pick[]) => ({
  x: Math.min(...picks.map(([x]) => x)),
  y: Math.min(...picks.map(([, y]) => y)),
});

/** Those cells lifted out of every grid the selection is of, and their images, but for one that is
 *  among the cells: that goes as they do. */
export function lift(picks: readonly Pick[]): Lifted {
  const own = gridsNow().map(({ path }) => ({ path, picks, image: null }));
  const has = new Map(
    own.map(({ path }) => [pathKey(path), new Set(picks.map(([x, y]) => key(x, y)))]),
  );
  const images = imagesNow().flatMap((image) =>
    own.flatMap(({ path }) => {
      const to = imageAt(image, path, 0, 0).path;
      if (editor.hidden[pathKey(to)]) return [];
      const taken = has.get(pathKey(to)) ?? new Set<string>();
      has.set(pathKey(to), taken);
      const rest: Pick[] = [];
      for (const [x, y, ch] of picks) {
        const at = imageAt(image, path, x, y);
        if (taken.has(key(at.x, at.y))) continue;
        taken.add(key(at.x, at.y));
        rest.push([at.x, at.y, ch]);
      }
      return rest.length ? [{ path: to, picks: rest, image }] : [];
    }),
  );
  const bases = new Map<string, Grid>();
  const blocks = [...images, ...own].map(({ path, picks, image }): Block => {
    const { rows } = gridAt(path);
    const base = bases.get(pathKey(path))?.rows ?? rows;
    bases.set(pathKey(path), { path, rows: without(base, picks) });
    return { path, stamp: stampOf(rows, picks), ...cornerOf(picks), image };
  });
  return { blocks, bases: [...bases.values()] };
}

/** `blocks`, and the mirror image of each on the other half, under them. */
export function withImages(blocks: Omit<Block, "image">[]): Block[] {
  const places = new Set(blocks.map(({ path }) => pathKey(path)));
  const { w, h } = mirrorNode();
  const images = imagesNow().flatMap((image) =>
    blocks.flatMap(({ path, stamp, x, y }): Block[] => {
      const to = imageAt(image, path, 0, 0).path;
      const place = `${pathKey(to)}${image.col ? " |" : ""}${image.row ? " -" : ""}`;
      if (places.has(place) || editor.hidden[pathKey(to)]) return [];
      places.add(place);
      return [
        {
          path: to,
          stamp: turnedOver(stamp, image),
          x: image.col ? w - x - stamp.w : x,
          y: image.row ? h - y - stamp.h : y,
          image,
        },
      ];
    }),
  );
  return [...images, ...blocks.map((b) => ({ ...b, image: null }))];
}

function turnedOver(stamp: Stamp, { col, row }: MirrorImage): Stamp {
  if (!col && !row) return stamp;
  return readStamp(
    flipRows(stampRows(stamp), col && row ? "hv" : col ? "h" : "v"),
    allCells(stamp.w, stamp.h),
  );
}

/** The grids with every block put down on them where it is now. */
export const putDown = ({ blocks, bases }: Lifted): Grid[] =>
  bases.map(({ path, rows }) => ({
    path,
    rows: blocks
      .filter((b) => pathKey(b.path) === pathKey(path))
      .reduce((r, { stamp, x, y }) => stampCells(r, stamp, x, y), rows),
  }));

/** The grids those blocks go down on, as they are. */
export const under = (blocks: readonly Block[]): Grid[] =>
  [...new Map(blocks.map(({ path }) => [pathKey(path), path])).values()].map(gridAt);
