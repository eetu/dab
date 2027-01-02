import { blankSprite, type Halves, type Side, type SpriteFile, TRANSPARENT } from "dab-core";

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

/** What another key or press does with a tool in hand: `["⇧", "adds"]`. */
export type More = [press: string, does: string];

export type ToolEntry = {
  id: Tool;
  label: string;
  key: string;
  hint: string;
  more?: More[];
  /** The tool's other way, on ⇧ and its key: what the tool is called then and does, and the two ways
   *  in a word, the tool's own first. */
  other?: { label: string; hint: string; words: [own: string, other: string] };
};

/** What draws with one of the two colours in hand. */
const SECOND: More = ["⌘", "second colour"];
const SIZE: More = ["[ ]", "brush size"];
const JOIN: More = ["⇧", "straight line from the last point"];

/** The rail, group by group: what takes hold of what is drawn, what draws, shapes, guides. `key` is the
 *  single-press shortcut, as in nib. `hint` follows the label and a colon, so it starts with what the
 *  tool does. */
export const TOOL_GROUPS: ToolEntry[][] = [
  [
    {
      id: "move",
      label: "Move",
      key: "v",
      hint: "drags a part or a shape",
      more: [
        ["⇧", "picks several"],
        ["double-click", "selects the whole colour"],
      ],
    },
    {
      id: "select",
      label: "Select",
      key: "m",
      hint: "takes a box of pixels, to move, copy or delete",
      more: [
        ["⇧", "adds"],
        ["⌥", "painted cells only"],
        ["drag the selection", "moves the pixels"],
      ],
    },
  ],
  [
    {
      id: "pencil",
      label: "Pencil",
      key: "b",
      hint: "draws with the selected colour",
      more: [SIZE, JOIN, SECOND],
    },
    {
      id: "eraser",
      label: "Eraser",
      key: "e",
      hint: "makes pixels transparent",
      more: [SIZE, JOIN],
    },
    {
      id: "fill",
      label: "Fill",
      key: "g",
      hint: "colours a connected area with the selected colour",
      more: [SECOND, ["hold G", "for one fill"]],
      other: {
        label: "Fill everywhere",
        hint: "colours every pixel of the colour you click, connected or not",
        words: ["connected pixels", "every pixel of the colour"],
      },
    },
    {
      id: "picker",
      label: "Picker",
      key: "i",
      hint: "takes a colour from the canvas",
      more: [
        ["⌥-click", "picks with any tool"],
        ["⌘", "picks the second colour"],
      ],
    },
  ],
  [
    {
      id: "line",
      label: "Line",
      key: "l",
      hint: "draws a straight line",
      more: [SIZE, ["⇧", "level, upright or 45°"], SECOND],
    },
    {
      id: "rect",
      label: "Rect",
      key: "r",
      hint: "draws a rectangle",
      more: [["⇧", "square"], SECOND],
      other: {
        label: "Filled rect",
        hint: "draws a filled rectangle",
        words: ["outline", "filled"],
      },
    },
    {
      id: "ellipse",
      label: "Ellipse",
      key: "o",
      hint: "draws an ellipse",
      more: [["⇧", "circle"], SECOND],
      other: {
        label: "Filled ellipse",
        hint: "draws a filled ellipse",
        words: ["outline", "filled"],
      },
    },
  ],
  [
    {
      id: "mark",
      label: "Mark",
      key: "k",
      hint: "lays guides that show on every layer. Click for a cross, drag for a line",
      more: [
        ["click a mark", "removes the mark"],
        ["⇧K", "hides marks"],
        ["⌥K", "clears marks"],
      ],
    },
  ],
];
export const TOOLS = TOOL_GROUPS.flat();

/** The tools a selection lives under. */
export const SELECTING: readonly Tool[] = ["select", "move"];

/** The tools that draw with a colour in hand. */
export const DRAWING: readonly Tool[] = ["pencil", "fill", "line", "rect", "ellipse"];

/** How wide each tool that has a size draws, in cells. */
export type Brush = { pencil: number; eraser: number; line: number };
export const WIDEST = 16;

export type Mirrors = Record<string, { on: boolean; over: Halves[] }>;

/** How a file has its slices: the side it is drawn from, and what they are called, the front first. */
export type FileCut = { side: Side; names: (string | undefined)[] };

export const editor = $state({
  /** The sprite as it is drawn from `side`. */
  sprite: blankSprite("untitled", 16, 16) as SpriteFile,
  /** The side of it looked at. Turning it is no edit: its file keeps the cut it has (`asFiled`). */
  side: "front" as Side,
  cut: { side: "front", names: [] } as FileCut,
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
  /** The slice looked at with `part` in hand, `n` from `side`, once it is another than the part begins
   *  on. Read by `stageSlice`, and only while both still hold. */
  looked: null as { part: string; side: Side; n: number } | null,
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
  /** The second colour in hand, and whether it is the one that draws: for as long as ⌘ is held
   *  over the canvas. */
  ink2: TRANSPARENT,
  second: false,
  brush: { pencil: 1, eraser: 1, line: 1 } as Brush,
  /** The tools set to their other way. */
  other: {} as Partial<Record<Tool, boolean>>,
  /** Freehand lines a cell wide go without the corner cells of their diagonal steps. */
  pixelPerfect: false,
  /** The right button draws with the second colour, rather than opening the menu. */
  rightDraws: false,
  grid: true,
  /** Draw the stage wrapped 3×3 around itself, so the seams of a tile show
   *  while they are being drawn. A desk pref, like the grid. */
  tile: false,
  onion: true,
  /** The slices either side of the one being drawn, faint, on a sprite in depth. */
  neighbours: true,
  /** With Select and Move: the same cells of every slice, not of the one in hand alone. */
  through: false,
  /** By node: whether what is drawn on one half goes on the other, and over which halves. The
   *  editor's alone, kept beside the file as the marks are. */
  mirrors: {} as Mirrors,
  playing: false,
  fps: 6,
  /** The play head, driven by the preview and read by the frame strip, so both
   *  show the same frame instead of each running its own clock. */
  playhead: 0,
  /** Which palette variant the canvas and previews are showing, or null for the
   *  palette itself. A recoloured sprite has to be viewable in each of its
   *  colourways, since that is what a consumer will draw. */
  variant: null as string | null,
  /** The variant whose decals the tools draw, or null for the drawing every variant shares. It
   *  counts only while that variant is shown (`decalsNow`). */
  decals: null as string | null,
  /** Which named run the play head is walking, or null for the whole strip. */
  animation: null as string | null,
  status: "" as string,
  /** Whether the status is a refusal or a failure — drawn in the error colour,
   *  where an outcome ("saved car.json") stays quiet. */
  statusBad: false,
});
