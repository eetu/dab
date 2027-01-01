// What the chrome is showing and how the canvas is drawing, remembered.
//
// Two granularities, because they do different jobs. FOLDING a panel reclaims
// the height it was taking in its rail — useful when a sprite has no variants
// and that panel is just a heading. HIDING a region reclaims the whole column
// or bar, which folding cannot do at all: fold every panel in the right rail
// and you still have 16rem of empty background beside the canvas.
//
// Both survive a reload. A panel you closed reopening on every dev-server
// restart is worse than one that never closed.

import type { Orbit } from "./voxels";

const KEY = "dab.chrome";

/** The three pieces of chrome around the canvas. */
export type Region = "left" | "right" | "dock";

/**
 * How the parts you are not drawing on are drawn.
 *
 * Solid by default: a part sitting on a body is a solid thing sitting on a
 * body, and drawing it see-through says something about the art that is not
 * true. Dim is for the moment you cannot tell which pixels are yours, and
 * outline for when even a dim copy is in the way — both of them a mode you
 * turn on, not the way the sprite looks.
 */
export type Underlay = "full" | "dim" | "outline";
export const UNDERLAYS: { id: Underlay; label: string; hint: string }[] = [
  { id: "full", label: "Solid", hint: "The other parts as they are" },
  { id: "dim", label: "Dim", hint: "The other parts faded" },
  { id: "outline", label: "Outline", hint: "The other parts as outlines" },
];

/**
 * The loupe: the sprite at a small fixed zoom, over the canvas.
 *
 * The one thing a canvas zoomed to ×29 cannot say is how the art reads at the
 * size it will be drawn at. ×1 is that size; the zoom is a knob because ×1 of a
 * 16×16 wheel on a 4K display is a postage stamp, and the question is "does this
 * read", not "is this literally one device pixel".
 *
 * A corner rather than a free position: a window that can sit anywhere sits over
 * the art half the time, and four choices are all this ever needed.
 */
export type Corner = "tl" | "tr" | "bl" | "br";
export const LOUPE_ZOOMS = [1, 2, 3, 4, 6, 8] as const;

type Loupe = { on: boolean; zoom: number; corner: Corner };

type Chrome = {
  folded: Record<string, boolean>;
  hidden: Record<string, boolean>;
  /** The folders of sprites standing open in the list, each by its whole path. */
  folders: Record<string, boolean>;
  underlay: Underlay;
  loupe: Loupe;
  /** Where the 3D panel looks from: the desk's, as the rest of the chrome. */
  voxels: Orbit;
  /** How clear what covers the part in hand is in 3D: 0, solid, to 1, not there. */
  clear: number;
  /** How high the frames are, px: as they were dragged to, whatever is in them. */
  dock: number;
};

const LOUPE: Loupe = { on: false, zoom: 1, corner: "br" };
/** A three-quarter look with the front, top and right side in sight: the three it is drawn from. */
const VOXELS: Orbit = { yaw: 0.6, pitch: 0.45 };
/** Enough for the part's own colours, with a tint left to say that something covers it. */
const CLEAR = 0.8;
/** Room for the frames, the heading of their parts and a lane or two; and the least, the frames. */
const DOCK = 176;
const LEAST = 120;
/** What is folded before anyone has said: most sprites are not models, and slices come by the dozen. */
const FOLDED = { voxels: true, slices: true };

const load = (): Chrome => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Chrome>;
    return {
      folded: { ...FOLDED, ...raw.folded },
      hidden: raw.hidden ?? {},
      folders: raw.folders ?? {},
      underlay: raw.underlay ?? "full",
      loupe: { ...LOUPE, ...raw.loupe },
      voxels: { ...VOXELS, ...raw.voxels },
      clear: raw.clear ?? CLEAR,
      dock: raw.dock ?? DOCK,
    };
  } catch {
    return {
      folded: { ...FOLDED },
      hidden: {},
      folders: {},
      underlay: "full",
      loupe: { ...LOUPE },
      voxels: { ...VOXELS },
      clear: CLEAR,
      dock: DOCK,
    };
  }
};

export const panels = $state(load());

const save = () => {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        folded: panels.folded,
        hidden: panels.hidden,
        folders: panels.folders,
        underlay: panels.underlay,
        loupe: panels.loupe,
        voxels: panels.voxels,
        clear: panels.clear,
        dock: panels.dock,
      }),
    );
  } catch {
    /* private mode, or a full quota: it still works for this session */
  }
};

export function toggleFold(id: string): void {
  panels.folded = { ...panels.folded, [id]: !panels.folded[id] };
  save();
}

/** Folders of sprites opened in the list, or folded away. */
export function setFolders(paths: string[], open: boolean): void {
  const folders = { ...panels.folders };
  for (const path of paths) {
    if (open) folders[path] = true;
    else delete folders[path];
  }
  panels.folders = folders;
  save();
}

export function toggleRegion(id: Region): void {
  panels.hidden = { ...panels.hidden, [id]: !panels.hidden[id] };
  save();
}

export function toggleLoupe(on = !panels.loupe.on): void {
  panels.loupe = { ...panels.loupe, on };
  save();
}

/** A stepper rather than a row of chips: the loupe is too small to hold one,
 *  and which zoom fits is the window's business, so the steps are picked there. */
export function setLoupeZoom(zoom: number): void {
  panels.loupe = { ...panels.loupe, zoom };
  save();
}

export function setLoupeCorner(corner: Corner): void {
  panels.loupe = { ...panels.loupe, corner };
  save();
}

/** Where the 3D panel looks from: remembered once a turn is let go, not on every move. */
export function setVoxelOrbit({ yaw, pitch }: Orbit): void {
  panels.voxels = { yaw, pitch };
  save();
}

export function setClear(clear: number): void {
  panels.clear = clear;
  save();
}

/** The frames that high, or as high as they begin with. */
export function setDock(high = DOCK): void {
  panels.dock = Math.max(LEAST, Math.round(high));
  save();
}

export function setUnderlay(id: Underlay): void {
  panels.underlay = id;
  save();
}

export const showing = (id: Region): boolean => !panels.hidden[id];
