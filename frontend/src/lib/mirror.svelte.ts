// Whether the mirror dialog is open, for the menus that open it and the dialog itself, and which
// side it keeps, which stays as it was left.
import type { Side } from "dab-core";

export const mirroring = $state<{ open: boolean; from: Side }>({ open: false, from: "right" });

export const openMirror = (): void => {
  mirroring.open = true;
};

export const closeMirror = (): void => {
  mirroring.open = false;
};
