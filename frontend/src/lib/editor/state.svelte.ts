import { blankSprite, type SpriteFile, TRANSPARENT } from "dab-core";

// The editor's state: the sprite being drawn and what the tools are set to.

export type Tool =
  | "pencil"
  | "eraser"
  | "fill"
  | "picker"
  | "line"
  | "rect"
  | "ellipse"
  | "select"
  | "move"
  | "mark";

/** The rail, in order. `key` is the single-press shortcut, as in nib. */
export const TOOLS: { id: Tool; label: string; key: string; hint: string }[] = [
  { id: "pencil", label: "Pencil", key: "b", hint: "Draw with the selected colour" },
  { id: "eraser", label: "Eraser", key: "e", hint: "Paint transparent" },
  { id: "fill", label: "Fill", key: "g", hint: "Fill a connected area" },
  {
    id: "picker",
    label: "Picker",
    key: "i",
    hint: "Take the colour under the cursor, or hold ⌥ with any tool",
  },
  { id: "line", label: "Line", key: "l", hint: "Drag a straight line" },
  { id: "rect", label: "Rect", key: "r", hint: "Drag a box, Shift to fill it" },
  { id: "ellipse", label: "Ellipse", key: "o", hint: "Drag a box, Shift to fill it" },
  {
    id: "select",
    label: "Select",
    key: "m",
    hint: "Drag a box (⇧ adds, ⌥ takes painted cells only), then drag inside it to move it",
  },
  {
    id: "move",
    label: "Move",
    key: "v",
    hint: "Click or drag what is under the pointer: a part, or a shape. ⇧ picks several, a double-click goes deeper",
  },
  {
    id: "mark",
    label: "Mark",
    key: "k",
    hint: "Click a cell for lines through it, or drag a line. Marks stay on every slice, over the art and out of the file. Press on one to take it off, and drag to take off others",
  },
];

export const editor = $state({
  sprite: blankSprite("untitled", 16, 16) as SpriteFile,
  /** The file this came from, so Save knows whether it is a new sprite. */
  file: null as string | null,
  dirty: false,
  /** Counts documents loaded: which one is in hand, for what keeps a note against it. */
  opened: 0,
  frame: 0,
  /**
   * Which node the tools write to: part names from the root down, `[]` for the
   * sprite itself. One document, a selected node — so a part edit is an ordinary
   * edit to the sprite and the undo stack keeps holding whole sprites.
   */
  path: [] as string[],
  /**
   * Which frame every other node shows, and which are hidden while drawing.
   * Both are editor state and neither is written to the file: a part's frame is
   * the consumer's to choose, and a door that is gone is the consumer not
   * drawing it. `"follow"` tracks the active node, which is what makes drawing a
   * raise across two parts legible. `"play:walk"` plays the node's own "walk" on
   * the one play head. Nothing chosen is "auto": the animation being played, if
   * the node has one by that name — how a deer's four legs walk with it.
   */
  shown: {} as Record<string, number | "follow" | `play:${string}`>,
  hidden: {} as Record<string, boolean>,
  /** Parts picked together, as path keys — the selected one always among them.
   *  What the Move tool's arrows, drags and Delete act on. Editor state, like
   *  shown and hidden: never written. */
  picked: [] as string[],
  tool: "pencil" as Tool,
  /** Palette character the pencil paints; `.` means transparent. */
  ink: TRANSPARENT,
  grid: true,
  /** Draw the stage wrapped 3×3 around itself, so the seams of a tile show
   *  while they are being drawn. A desk pref, like the grid. */
  tile: false,
  onion: true,
  /** The slices either side of the one being drawn, faint, on a sprite in depth. */
  neighbours: true,
  playing: false,
  fps: 6,
  /** The play head, driven by the preview and read by the frame strip, so both
   *  show the same frame instead of each running its own clock. */
  playhead: 0,
  /** Which palette variant the canvas and previews are showing, or null for the
   *  palette itself. A recoloured sprite has to be viewable in each of its
   *  colourways, since that is what a consumer will draw. */
  variant: null as string | null,
  /** Which named run the play head is walking, or null for the whole strip. */
  animation: null as string | null,
  status: "" as string,
  /** Whether the status is a refusal or a failure — drawn in the error colour,
   *  where an outcome ("saved car.json") stays quiet. */
  statusBad: false,
});
