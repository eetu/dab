<script lang="ts">
  // The drawing surface: one canvas, nearest-neighbour, plus a live preview of
  // the shape being dragged so a rectangle can be placed before it is painted.
  //
  // Drawn rather than laid out as DOM cells. A 72×18 sprite is 1296 cells and a
  // div per cell is survivable, but the sprites this tool exists for are the
  // ones that grow, and a canvas costs the same at any size.
  //
  // The gesture vocabulary is nib's, because these are the same hands: pinch to
  // zoom, two-finger scroll to pan, ⌘/ctrl-wheel to zoom at the cursor, space or
  // middle-drag to pan, and a plain drag paints. Two fingers down means the
  // gesture belongs to the viewport, so a pinch never leaves a stray pixel.
  //
  // Cut open in 3D, a sprite has its stage laid on the cut by one CSS matrix, so what is drawn over
  // the art, and every tool, is at that angle too. A press beside the cut turns the sprite.
  import {
    addLine,
    brushStart,
    cellColour,
    cutAs,
    depthOf,
    gridAt,
    groupBox,
    levelOf,
    type Line,
    linePoints,
    nodeAt,
    rectPoints,
    rowsIn,
    shapePoints,
    type SpriteBody,
    standing,
    TRANSPARENT,
    wayOf,
  } from "dab-core";
  import { untrack } from "svelte";

  import AxisControl from "./AxisControl.svelte";
  import { POINTERS } from "./cursors";
  import {
    activeNode,
    activeRef,
    addLineAt,
    afloat,
    beginPerspective,
    beginStroke,
    beginTurn,
    blocked,
    bodyPath,
    boxOn,
    brush,
    brushSize,
    cellsNow,
    cellsOf,
    clearMarks,
    clearSelection,
    clipboard,
    copySelection,
    cutSelection,
    decalsNow,
    deleteSelection,
    DRAWING,
    drawShape,
    editor,
    endPerspective,
    fillAt,
    fillPreview,
    flipSelection,
    frameOf,
    gesture,
    goesThrough,
    gridName,
    gridsNow,
    hasSelection,
    imagesHere,
    inDepth,
    inkNow,
    isHidden,
    isSelected,
    lastEnd,
    lookAtSlice,
    markAt,
    markLine,
    marks,
    markSelection,
    markSpot,
    moveParts,
    neighbourSlices,
    nodeName,
    nodeOrigin,
    noPlay,
    noThrough,
    nudgeSelection,
    offSlice,
    ONE_SLICE,
    onSlices,
    partAside,
    partAt,
    partBox,
    pasteClipboard,
    pasteFloating,
    pathKey,
    perspective,
    perspectiveAt,
    pickAt,
    pickedPaths,
    pickNode,
    pickParts,
    playLength,
    readOnly,
    removeLineAt,
    resolvePart,
    restoreMarks,
    rewind,
    rowsInSight,
    selectAll,
    selectBox,
    selectColourAt,
    SELECTING,
    selection,
    selectNode,
    selectShapeAt,
    selectShapes,
    setPlaying,
    shownFrame,
    shownVariant,
    sizeOf,
    sliceWord,
    stageBox,
    stageNode,
    stagePath,
    stageSlice,
    stampPerspective,
    strokePoints,
    strokeTo,
    toggleThrough,
    toolMore,
    toolNow,
    TOOLS,
    turning,
    undoEdit,
    wipeMarks,
    withLineAt,
  } from "./editor.svelte";
  import { twoFingers, zoomAndPan } from "./gestures";
  import { toolDone, toolUsed } from "./hold";
  import Loupe from "./Loupe.svelte";
  import Marks from "./Marks.svelte";
  import { lineAimed, type MenuItem, openMenu, typing } from "./menu.svelte";
  import { openMirror } from "./mirror.svelte";
  import MirrorLines from "./MirrorLines.svelte";
  import { panels, toggleLoupe } from "./panels.svelte";
  import { openPartDialog } from "./partdialog.svelte";
  import PerspectiveBar from "./PerspectiveBar.svelte";
  import PlaneHandles from "./PlaneHandles.svelte";
  import PlayBar from "./PlayBar.svelte";
  import { type NodeStyle, paintRows, paintShown, type Shown, shownOn } from "./render";
  import RotateBar from "./RotateBar.svelte";
  import {
    fitView,
    isTurned,
    layNow,
    letGo as letGoTurned,
    panView,
    space,
    turnBy,
    type View,
    viewNow,
    zoomNow,
    zoomView,
  } from "./space.svelte";
  import { backdrop } from "./theme.svelte";
  import Turned from "./Turned.svelte";
  import TurnHandles from "./TurnHandles.svelte";
  import { fitStage, viewport } from "./viewport.svelte";
  import { spotOn } from "./voxels";

  type Props = {
    /** Opens the flatten dialog — the file side lives with the folder, in App. */
    onflatten?: () => void;
  };
  type Cell = { x: number; y: number };

  let { onflatten }: Props = $props();

  let pane: HTMLDivElement | null = $state(null);
  let canvas: HTMLCanvasElement | null = $state(null);
  let tiles: HTMLCanvasElement | null = $state(null);
  let drag: Cell | null = $state(null);
  let hover: Cell | null = $state(null);
  /** The stage's cell under the pointer: what Move would take hold of. */
  let over: Cell | null = $state(null);
  let shift = $state(false);
  let alt = $state(false);
  let panning = $state(false);
  /** The sprite being turned in 3D: where the drag began, and how it was turned then. */
  let orbiting: { x: number; y: number; from: View } | null = $state.raw(null);
  /** The box being dragged out before it selects anything: in the active node's cells with
   *  Select, in the stage's with Move. */
  let marquee: { from: Cell; to: Cell } | null = $state(null);
  /** A drag that is carrying the selection, from one cell to the `last` it crossed into,
   *  so travel is whole cells only. `again`: the block was on the move already, and rides
   *  on the undo entry of its first drag. */
  let moving: { from: Cell; last: Cell; again: boolean } | null = $state(null);
  /** A drag that is carrying the picked parts by their placement. `at` is the sprite's
   *  cell it has got to; `fresh` until it has moved, so the whole drag is one undo entry
   *  the way a stroke is. */
  let placing: { at: Cell; fresh: boolean } | null = $state(null);
  /** A mark being laid, from one of the stage's cells to another. */
  let marking: { from: Cell; to: Cell } | null = $state(null);
  /** Marks being wiped off: the stage's cell the drag has got to, null while it is off the stage. */
  let wiping: { at: Cell | null } | null = $state(null);
  let flashOn = $state(false);

  // A fresh selection flashes: on a dense sprite a one-pixel dashed outline is
  // easy to miss, and "did that click select what I meant?" is the question the
  // tool has to answer instantly.
  $effect(() => {
    if (!selection.flash) return;
    flashOn = true;
    const t = setTimeout(() => (flashOn = false), 180);
    return () => clearTimeout(t);
  });

  /** What the stage draws: the sprite at a slice, what its parts have there with it, or the
   *  level being drawn, alone. `base` is the path of that level or slice, which the painter
   *  has as `[]`; a part's path is the same for both. */
  const sprite = $derived(stageNode());
  const slice = $derived(stageSlice());
  const base = $derived(stagePath());
  const pathOf = (path: string[]) => (path.length ? path : base);
  /** Where the grid lies on a sprite cut open in 3D. */
  const lay = $derived(layNow());
  const px = $derived(zoomNow());

  // The play head lives here because the surface is what plays. One interval,
  // one frame number: the strip follows `shownFrame`, so the two cannot be
  // showing different frames, and a reload or a load stops it (loadSprite).
  $effect(() => {
    if (!editor.playing) return;
    const steps = playLength(activeNode());
    // Selecting a single-frame part, or an animation of one with no cycle
    // showing, leaves the mode with nothing to run: stop rather than sitting lit
    // over a still picture.
    if (steps < 2) {
      setPlaying(false);
      return;
    }
    const id = setInterval(
      () => (editor.playhead = (editor.playhead + 1) % steps),
      1000 / Math.max(1, editor.fps),
    );
    return () => clearInterval(id);
  });

  // The bar's cost readout is about the cell under the pointer.
  $effect(() => {
    perspective.at = perspective.on ? hover : null;
  });

  /** Every slice looked through, while a selection goes through them. */
  const seen = $derived(goesThrough() && !editor.playing ? rowsInSight() : null);

  /** The other parts picked with the selected one, outlined as it is. */
  const company = $derived.by(() => {
    if (editor.picked.length < 2) return [];
    return pickedPaths().flatMap((path) => {
      const key = pathKey(path);
      const at = partBox(path);
      if (!at || key === pathKey(editor.path)) return [];
      return [{ ...at, key, x: at.x - box.x, y: at.y - box.y }];
    });
  });

  /** The frame the surface draws: the play head while playing, otherwise the
   *  frame being edited. */
  const surfaceFrame = $derived(shownFrame(activeNode()));

  /** The row or column that the menu's item is about. */
  const aimed = $derived(lineAimed());
  const opens = $derived(aimed?.into === undefined ? null : { ...aimed, into: aimed.into });
  /** What is on the stage: the sprite, or as it would be with the line that the menu would put in. */
  const art = $derived.by((): SpriteBody => {
    if (!opens) return sprite;
    const next = withLineAt(opens.line, opens.into, opens.copy ? opens.of : undefined);
    return (levelOf(editor.path) === null ? next : nodeAt(next, editor.path)) ?? sprite;
  });
  /** Rows of the node in hand, as they would be then. */
  const opened = (rows: string[]): string[] => {
    if (!opens) return rows;
    const body = { name: "", w: node.w, h: node.h, palette: {}, frames: [rows] };
    return addLine(body, opens.line, opens.into, opens.copy ? opens.of : undefined).frames[0];
  };
  /** The stage's own size, which is the box's but for that line. */
  const size = $derived(levelOf(editor.path) === null ? groupBox(art, resolvePart) : art);
  /** That line and the one the pointer was on, as boxes on the stage. */
  const lines = $derived.by(() => {
    if (!aimed) return [];
    const { line, of, into, gone } = aimed;
    const across = line === "row";
    const box = (n: number, kind: string) => ({
      kind,
      x: origin.x + (across ? 0 : n),
      y: origin.y + (across ? n : 0),
      w: across ? node.w : 1,
      h: across ? 1 : node.h,
    });
    if (into === undefined) return [box(of, gone ? "gone" : "")];
    return [box(into <= of ? of + 1 : of, ""), box(into, "new")];
  });

  /** The whole of what there is to draw, where it stands. */
  const stand = $derived(
    standing(art, 0, {
      // The active node walks the run while playing; every other part sits on the
      // frame it was put on, or follows this one — the same rule as when stopped.
      frameOf: (path: string[], n: SpriteBody) => frameOf(pathOf(path), n, surfaceFrame),
      resolve: resolvePart,
      // With a part in hand, a body put away stays so at whichever slice the part is on.
      hidden: (path: string[]) => isHidden(pathOf(path)),
    }),
  );
  /** What of it the stage shows: what is on the slice, and a part in hand whole, so a seat is seen as
   *  the seat it is and not as the first sliver of it. Laid on a cut in 3D, where the rest of the seat
   *  is seen where it is, it has of that too only what is on the slice. */
  const shown = $derived(
    shownOn(
      stand,
      slice,
      shownVariant(),
      (path) => !lay && path.length > 0 && pathKey(path) === pathKey(editor.path),
    ),
  );
  /** A part in hand that is on no part of the slice has the tint of the slices on its side. */
  const held = $derived.by((): NodeStyle => {
    const aside = lay ? null : partAside();
    if (!aside) return "full";
    return aside === "before" ? "ghost" : "ghostNext";
  });

  /** The whole assembly's box, in the sprite's coordinates. The canvas covers
   *  this rather than the sprite's own grid, so a part hanging off an edge is
   *  visible instead of cropped out of the view it is being drawn in. */
  const box = $derived(stageBox());
  /**
   * Whether the node being edited is one of the hidden ones.
   *
   * Everything the canvas draws for the ACTIVE node — its onion skin, the
   * selection tint, the marching ants, the box outline, a shape being dragged —
   * is drawn beside the assembly rather than inside it, so none of it noticed
   * that the node was hidden. Hiding a part left its ghost on the screen.
   *
   * A borrowed part keeps its BOX, because that is what says it is selected and
   * what you are about to move — but none of the pixel furniture, because it has
   * no pixels of its own to select.
   */
  const nodeHidden = $derived(isHidden(editor.path));
  /** Selected, but borrowed: there is a box to show and nothing to draw in it. */
  const borrowed = $derived(!!activeRef());
  /** Whether the canvas should draw the furniture that is about PIXELS — the
   *  onion skin, the ants, the selection tint. A borrowed part has none, and
   *  neither has a sprite that is playing: what is on screen then is what the
   *  game draws, which is the whole reason to watch it. */
  const drawable = $derived(!nodeHidden && !borrowed && !editor.playing && !offSlice());
  /** The node being edited, a borrowed one as it is sliced here, and where its top-left sits on
   *  that canvas. */
  const node = $derived(borrowed ? cutAs(activeNode(), wayOf(editor.sprite)) : activeNode());
  const origin = $derived.by(() => {
    const o = nodeOrigin(editor.path);
    return { x: o.x - box.x, y: o.y - box.y };
  });

  const at = (e: PointerEvent | WheelEvent | { clientX: number; clientY: number }) => {
    const r = pane?.getBoundingClientRect();
    return r ? { x: e.clientX - r.left, y: e.clientY - r.top } : { x: 0, y: 0 };
  };

  const fingers = twoFingers((factor, p) => zoomView(factor, at(p)), panView);

  const within = (p: Cell, size: { w: number; h: number }) =>
    p.x >= 0 && p.y >= 0 && p.x < size.w && p.y < size.h;

  /** Pointer position in the canvas's own pixels, on it or off it. Floor, not
   *  round: the pixel under the cursor is the one you are pointing at, not the
   *  nearest boundary. */
  function spotAt(e: MouseEvent): Cell {
    if (isTurned()) {
      if (!lay) return { x: -1, y: -1 };
      const p = at(e);
      const [x, y] = spotOn(
        lay,
        (p.x - viewport.paneW / 2 - lay.tx) / lay.scale,
        (p.y - viewport.paneH / 2 - lay.ty) / lay.scale,
      );
      return { x: Math.floor(x), y: Math.floor(y) };
    }
    const r = canvas?.getBoundingClientRect();
    if (!r) return { x: -1, y: -1 };
    return {
      x: Math.floor(((e.clientX - r.left) / r.width) * box.w),
      y: Math.floor(((e.clientY - r.top) / r.height) * box.h),
    };
  }
  const stageAt = (e: MouseEvent): Cell | null => {
    const p = spotAt(e);
    return within(p, box) ? p : null;
  };

  /** A cell of the stage as the sprite counts them. */
  const onSprite = (p: Cell): Cell => ({ x: p.x + box.x, y: p.y + box.y });

  /** The cells from one of the stage's to another, as the sprite counts them. */
  const lineOf = (from: Cell, to: Cell): Cell[] =>
    linePoints(from.x + box.x, from.y + box.y, to.x + box.x, to.y + box.y).map(([x, y]) => ({
      x,
      y,
    }));

  /** Pointer position in the ACTIVE node's own pixels, on its grid or off it. */
  const nodeSpot = (e: MouseEvent): Cell => {
    const p = spotAt(e);
    return { x: p.x - origin.x, y: p.y - origin.y };
  };
  /** The same, or null when it is outside that node — where the painting tools
   *  have nothing to write to. */
  const cellAt = (e: MouseEvent): Cell | null => {
    const p = nodeSpot(e);
    return within(p, node) ? p : null;
  };

  const isBlank = (rows: string[]) => rows.every((r) => !/[^.]/.test(r));

  /** The deepest part under a stage pixel that has something drawn there, or
   *  `base` for the sprite itself, or the level or slice in its place. Clicking the
   *  thing you want to draw on is the loop, so this answers "which node did that
   *  click mean?".
   *
   *  A part with nothing in the frame it is showing is hit by its whole BOX
   *  instead. A blank part draws no pixels, so by the pixel rule it could never
   *  be clicked at all — and a part you have just added is blank by definition.
   *  It does swallow clicks on whatever is under it, which is the trade: that
   *  lasts exactly until you draw the first pixel in it. */
  function nodeUnder(at: { x: number; y: number }): string[] | null {
    const { x, y } = onSprite(at);
    for (const it of [...shown].reverse()) {
      const rows = (!it.path.length && seen) || it.rows;
      const ch = rows[y - it.y]?.[x - it.x];
      // You cannot click what is not drawn.
      if (ch && (ch !== TRANSPARENT || isEmpty(it))) return pathOf(it.path);
    }
    return null;
  }
  const isPart = (path: string[]) => !!partAt(path);

  /** Whether a part has nothing in it at the frame it shows, on any of its slices. */
  const isEmpty = ({ path, rows, body, frame }: Shown) =>
    path.length > 0 &&
    isBlank(rows) &&
    Array.from({ length: depthOf(body) }, (_, n) => gridAt(body, n)).every((grid) =>
      isBlank(grid?.frames[frame] ?? []),
    );

  /**
   * Parts showing an empty frame, as boxes on the stage.
   *
   * Without this a part you have just added is invisible: it has no pixels yet,
   * so there is nothing to see and nothing to aim at. The box says where it is
   * and how big it is, which is what you need before the first pixel goes in.
   */
  const ghosts = $derived(
    shown.filter(isEmpty).map(({ path, x, y, body }) => {
      return { key: pathKey(path), x: x - box.x, y: y - box.y, w: body.w, h: body.h };
    }),
  );

  const isShape = (t: string) => t === "line" || t === "rect" || t === "ellipse";
  const isFreehand = (t: string) => t === "pencil" || t === "eraser";

  const MAC = navigator.platform.startsWith("Mac");
  /** ⌘ over the canvas, or Ctrl where there is none, has the second colour in hand, as has a right
   *  button that draws. A stroke keeps the one it began with. */
  function takeSecond(e: MouseEvent | KeyboardEvent) {
    if (drag) return;
    const draws = picking || DRAWING.includes(editor.tool);
    const held = e.metaKey || (!MAC && e.ctrlKey) || (rightDrew && "buttons" in e && e.buttons & 2);
    editor.second = !!over && draws && !!held;
  }

  /** The last press was of the right button and drew, so the menu it asks for does not open. */
  let rightDrew = false;
  /** Whether the right button draws here. With ⌃ it opens the menu, as it does beside the grid. */
  const drawsRight = (e: PointerEvent) =>
    editor.rightDraws &&
    e.button === 2 &&
    !e.ctrlKey &&
    (picking || DRAWING.includes(editor.tool)) &&
    !!cellAt(e);

  function down(e: PointerEvent) {
    rightDrew = false;
    // A second finger takes the gesture away from the tools: abort whatever the
    // first one was drawing rather than finishing it under a pinch.
    if (fingers.down(e)) {
      letGo();
      return;
    }
    // A turn in progress owns the canvas — every tool would be writing to a
    // document about to be rebuilt at the next angle. BEFORE the capture:
    // capturing here stole the pointer from anything floating over the pane,
    // which is what killed the rotate bar's buttons. Panning stays available,
    // and takes its own capture below.
    if (turning.on && !viewport.hand && e.button !== 1) return;
    // The perspective brush owns it the same way, and a click there is a stamp
    // rather than any tool's. Panning stays, as it does for a turn.
    if (perspective.on && !viewport.hand && e.button !== 1) {
      const c = e.button === 0 ? cellAt(e) : null;
      if (c) stampPerspective(c);
      return;
    }
    // So does playing: a stroke on a frame that is about to be replaced by the
    // next one lands on whichever frame the interval happened to be showing.
    // Panning and zooming stay — looking at it is the point.
    if (editor.playing && !viewport.hand && e.button !== 1) return;
    // Capture so a stroke that leaves the canvas still ends on this element.
    // Guarded: a pointer id the browser doesn't know — a synthetic event from a
    // test, or a device that has already released — throws here, and an
    // exception at the top of the handler swallows the whole stroke.
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* not a live pointer; the stroke still works, it just isn't captured */
    }
    if (viewport.hand || e.button === 1) {
      panning = true;
      return;
    }
    // On a Mac a press with ⌃ is a right-click, and the menu's.
    rightDrew = drawsRight(e);
    if ((e.button !== 0 && !rightDrew) || (MAC && e.ctrlKey)) return;
    if (isTurned() && !stageAt(e)) {
      orbiting = { x: e.clientX, y: e.clientY, from: viewNow() };
      return;
    }
    shift = e.shiftKey;
    alt = e.altKey;
    over = stageAt(e);
    takeSecond(e);
    toolUsed();
    if (editor.tool === "move") return grab(e);
    // A mark is laid on the stage and writes nothing, so it goes on a hidden or a borrowed node too.
    if (editor.tool === "mark" && !alt) {
      const s = stageAt(e);
      if (!s) return;
      if (marks.shown && markAt(onSprite(s))) {
        wiping = { at: s };
        wipeMarks([onSprite(s)]);
      } else marking = { from: s, to: s };
      gesture.abort = abortGesture;
      return;
    }
    const off = offSlice();
    if (off) {
      editor.status = off;
      editor.statusBad = true;
      return;
    }
    // Select is about the active node's pixels, and only those: a press inside the
    // selection carries it, one anywhere else, on the grid or off it, starts a box.
    if (editor.tool === "select") {
      if (blocked()) return;
      const p = nodeSpot(e);
      if (!shift && isSelected(p.x, p.y)) carry(p);
      else marquee = { from: p, to: p };
      gesture.abort = abortGesture;
      return;
    }
    const p = cellAt(e);
    if (!p) return;
    // Painting on something you cannot see is how a stroke ends up on the wrong
    // node without anyone noticing. Say so rather than swallowing it.
    if (nodeHidden) {
      editor.status = `${gridName()} is hidden, so nothing can be drawn there`;
      editor.statusBad = true;
      return;
    }
    // ⌥ over a brush takes the colour and leaves the tool where it was — the
    // pick is the one thing you want mid-stroke, and switching to the picker to
    // get it costs two keys and your place. Select keeps ⌥ for its box, which
    // then takes only the painted cells.
    if (alt || editor.tool === "picker") return pickAt(p.x, p.y);
    if (editor.tool === "fill") return fillAt(p.x, p.y);
    drag = p;
    gesture.abort = abortGesture;
    if (!isShape(editor.tool)) {
      beginStroke(p, shift);
      committed = true;
    }
  }

  /**
   * Move's press: it takes hold of what is under it, and the same drag carries it.
   *
   * What is under it is the selection, else a part, which goes by its placement, else
   * the shape drawn there, which goes by its pixels. Shift adds to what is picked or
   * takes out of it, and that is all the press does. On nothing, it lets go of
   * everything and starts a box.
   */
  function grab(e: PointerEvent) {
    const s = spotAt(e);
    const held = nodeSpot(e);
    gesture.abort = abortGesture;
    if (!shift && drawable && isSelected(held.x, held.y)) {
      return carry(held);
    }
    const found = nodeUnder(s);
    if (!found) {
      if (!shift) selectNode(base);
      marquee = { from: s, to: s };
      return;
    }
    if (isPart(found)) {
      if (shift) return staying(() => pickNode(found));
      // One already picked with others carries them all; any other is picked alone.
      if (!(editor.picked.length > 1 && editor.picked.includes(pathKey(found))))
        staying(() => selectNode(found));
      placing = { at: { x: s.x + box.x, y: s.y + box.y }, fresh: true };
      return;
    }
    if (pathKey(found) !== pathKey(editor.path)) selectNode(found);
    const p = nodeSpot(e);
    selectShapeAt(p.x, p.y, shift);
    if (!shift) carry(p);
  }

  /** Take parts in hand and stay on the slice they were pressed on. */
  function staying(pick: () => void) {
    const at = slice;
    pick();
    lookAtSlice(at);
  }

  const carry = (from: Cell) => (moving = { from, last: from, again: afloat() });

  /** What a box dragged with Move takes: the parts drawn in it, or the shapes where
   *  there are none. */
  function pickIn(from: Cell, to: Cell, add: boolean) {
    const parts: string[] = [];
    const cells: [number, number][] = [];
    for (let y = Math.max(0, Math.min(from.y, to.y)); y <= Math.max(from.y, to.y); y++) {
      if (y >= box.h) break;
      for (let x = Math.max(0, Math.min(from.x, to.x)); x <= Math.max(from.x, to.x); x++) {
        if (x >= box.w) break;
        const found = nodeUnder({ x, y });
        if (!found) continue;
        const key = pathKey(found);
        if (!isPart(found)) cells.push([x + box.x, y + box.y]);
        else if (!parts.includes(key)) parts.push(key);
      }
    }
    if (parts.length) return staying(() => pickParts([...(add ? editor.picked : []), ...parts]));
    if (!cells.length) return;
    if (pathKey(base) !== pathKey(editor.path)) selectNode(base);
    selectShapes(cells, add);
  }

  /** Whether the gesture in progress has already written to the document — a
   *  stroke paints from its first point, a carry commits on its first cell of
   *  travel, a shape only commits on release. Decides what aborting undoes. */
  let committed = false;

  /**
   * Abandon the drag in progress — the first rung of the app's Escape ladder.
   *
   * A gesture is one undo entry however far it has travelled, so aborting one
   * that has already written is exactly one undo; one that has not (a marquee
   * being dragged out, a shape still previewing) just lets go of its state. The
   * only exit a wrong rectangle used to have was finish-then-undo.
   *
   * A block goes back to where this drag took it from, its marquee with it, and one
   * on the move before it stays so.
   */
  function abortGesture() {
    if (moving) nudgeSelection(moving.from.x - moving.last.x, moving.from.y - moving.last.y);
    if (committed && !moving?.again) undoEdit();
    if (wiping) restoreMarks();
    letGo();
  }

  /** Forget the drag in progress, keeping what it has written. */
  function letGo() {
    panning = false;
    orbiting = null;
    drag = null;
    marquee = null;
    moving = null;
    placing = null;
    marking = null;
    wiping = null;
    committed = false;
    gesture.abort = null;
  }

  function move(e: PointerEvent) {
    if (fingers.move(e)) return;
    if (panning) {
      panView(e.movementX, e.movementY);
      return;
    }
    if (orbiting) {
      turnBy(e.clientX - orbiting.x, e.clientY - orbiting.y, orbiting.from);
      return;
    }
    if (placing) {
      const s = spotAt(e);
      const to = { x: s.x + box.x, y: s.y + box.y };
      if (to.x === placing.at.x && to.y === placing.at.y) return;
      const was = box;
      moveParts(to.x - placing.at.x, to.y - placing.at.y, placing.fresh);
      committed = true;
      placing = { at: to, fresh: false };
      // The stage grows with a part that leaves it, and is centred: held still, or the
      // cells would slide away under the pointer.
      panView(
        (box.x + box.w / 2 - was.x - was.w / 2) * px,
        (box.y + box.h / 2 - was.y - was.h / 2) * px,
      );
      return;
    }
    const p = cellAt(e);
    hover = p;
    over = stageAt(e);
    shift = e.shiftKey;
    alt = e.altKey;
    takeSecond(e);
    // Off the grid too: a block goes over the edge with the pointer, and comes back whole.
    if (moving) {
      const to = nodeSpot(e);
      if (to.x === moving.last.x && to.y === moving.last.y) return;
      committed = true;
      nudgeSelection(to.x - moving.last.x, to.y - moving.last.y);
      moving.last = to;
      return;
    }
    if (marking) {
      marking = { from: marking.from, to: over ?? marking.to };
      return;
    }
    if (wiping) {
      if (over) wipeMarks(lineOf(wiping.at ?? over, over), true);
      wiping = { at: over };
      return;
    }
    if (marquee) {
      marquee = { from: marquee.from, to: editor.tool === "move" ? spotAt(e) : nodeSpot(e) };
      return;
    }
    if (!drag || !p) return;
    if (isShape(editor.tool)) return; // preview only until release
    strokeTo(p);
    drag = p;
  }

  function up(e: PointerEvent) {
    finish(e);
    takeSecond(e);
    toolDone();
  }

  function finish(e: PointerEvent) {
    fingers.up(e);
    panning = false;
    const travelled = committed;
    committed = false;
    gesture.abort = null;
    if (orbiting) {
      orbiting = null;
      letGoTurned();
      return;
    }
    const p = cellAt(e) ?? hover;
    if (placing) {
      placing = null;
      return;
    }
    if (moving) {
      moving = null;
      if (travelled) return;
      // A press on the selection that went nowhere is a click: Select lets go, and Move
      // picks the shape under it, or a marquee carried over from another frame would
      // swallow every click. A block on the move is what was clicked already.
      if (editor.tool === "select") clearSelection();
      else if (p && !afloat()) selectShapeAt(p.x, p.y);
      return;
    }
    if (marking) {
      const [from, to] = [marking.from, marking.to].map(onSprite);
      marking = null;
      if (from.x !== to.x || from.y !== to.y) markLine(from, to);
      else markSpot(from);
      return;
    }
    if (wiping) {
      wiping = null;
      return;
    }
    if (marquee) {
      const { from, to } = marquee;
      marquee = null;
      const still = from.x === to.x && from.y === to.y;
      if (editor.tool === "move") {
        if (!still) pickIn(from, to, e.shiftKey);
      } else if (!still) selectBox(from, to, e.altKey, e.shiftKey);
      else if (!e.shiftKey) clearSelection();
      return;
    }
    if (drag && p && isShape(editor.tool)) drawShape(drag, p, shift);
    drag = null;
  }

  /**
   * What a right-click on the canvas offers.
   *
   * Everything here already worked from the keyboard and none of it was
   * findable — cut, copy and paste have been on ⌘X/C/V since the selection
   * existed, and pulling a selection out into a part was behind a dialog in
   * another panel. A menu at the pointer is where a person looks for them.
   */
  /** The whole-node turn, and the door out when it refuses: a parted node
   *  cannot turn — its parts would sit still under the spinning grid — so the
   *  verb that CAN turn it, flatten, stands next to the greyed one. */
  function wholeTurnItems(name: string, why: string | null): MenuItem[] {
    const parted = (node.parts?.length ?? 0) > 0;
    const items: MenuItem[] = [
      {
        label: `Rotate ${name}…`,
        hint: parted ? "parts do not turn — flatten first" : undefined,
        disabled: !!why || parted,
        run: () => beginTurn(true),
      },
    ];
    if (parted && onflatten) {
      items.push({ label: "Flatten to a sprite…", disabled: !!why, run: onflatten });
    }
    return items;
  }

  /** Watching it move, from the menu as well as from P and the strip. Greyed
   *  with the reason on a single frame rather than missing. */
  const playItem = (): MenuItem => ({
    label: "Play",
    hint: noPlay() ?? "P",
    disabled: !!noPlay(),
    run: () => setPlaying(true),
  });

  /** The window that says how the art reads at the size it will be drawn at. */
  const loupeItem = (): MenuItem => ({
    label: panels.loupe.on ? "Hide the loupe" : "Show the loupe",
    run: () => toggleLoupe(),
  });

  /** The marks, and the one at a cell of the stage. */
  function markItems(s: Cell | null): MenuItem[] {
    const there = s && marks.shown ? onSprite(s) : null;
    const items: MenuItem[] = [];
    if (hasSelection()) items.push({ label: "Mark the outline", run: markSelection });
    if (there && markAt(there))
      items.push({ label: "Remove this mark", run: () => wipeMarks([there]) });
    if (marks.list.length) {
      items.push(
        {
          label: marks.shown ? "Hide the marks" : "Show the marks",
          hint: "⇧K",
          run: () => (marks.shown = !marks.shown),
        },
        { label: `Clear the marks (${marks.list.length})`, hint: "⌥K", run: clearMarks },
      );
    }
    if (marks.cleared.length) {
      items.push({
        label: `Put the marks back (${marks.cleared.length})`,
        hint: marks.list.length ? undefined : "⌥K",
        run: restoreMarks,
      });
    }
    return items.length ? [{ kind: "separator" }, ...items] : [];
  }

  /** The clipboard laid on a plane — or why not yet. */
  function perspectiveItem(why: string | null): MenuItem {
    const rows = brush();
    return {
      label: "Perspective brush",
      hint: why ? undefined : rows ? `${rows[0].length}×${rows.length}` : "copy something first",
      disabled: !!why || !rows,
      run: beginPerspective,
    };
  }

  /** A double-click with Move goes one deeper than the click: from a part to the shape
   *  in it, and from a shape to every cell of the colour under the pointer. */
  function deeper(e: MouseEvent) {
    if (editor.tool !== "move" || e.shiftKey || turning.on || perspective.on || !drawable) return;
    const c = cellAt(e);
    if (!c) return;
    if (hasSelection()) selectColourAt(c.x, c.y);
    else selectShapeAt(c.x, c.y);
  }

  /** The row and the column of a cell of the node in hand: one put in on either side of it, doubled, or
   *  taken out. In a menu of their own, eight verbs being more than the canvas menu has room for. */
  function lineMenu(e: MouseEvent, at: Cell) {
    const items = (line: Line, [before, after]: [string, string]): MenuItem[] => {
      const n = line === "row" ? at.y : at.x;
      return [
        {
          label: `Insert ${line} ${before}`,
          aim: { line, of: n, into: n },
          run: () => addLineAt(line, n),
        },
        {
          label: `Insert ${line} ${after}`,
          aim: { line, of: n, into: n + 1 },
          run: () => addLineAt(line, n + 1),
        },
        {
          label: `Duplicate ${line}`,
          aim: { line, of: n, into: n + 1, copy: true },
          run: () => addLineAt(line, n + 1, n),
        },
        {
          label: `Remove ${line}`,
          danger: true,
          disabled: (line === "row" ? node.h : node.w) < 2,
          aim: { line, of: n, gone: true },
          run: () => removeLineAt(line, n),
        },
      ];
    };
    const all = onSlices() && inDepth() ? `, on every ${sliceWord()}` : "";
    openMenu(e, `row ${at.y}, column ${at.x}${all}`, [
      ...items("row", ["above", "below"]),
      { kind: "separator" },
      ...items("column", ["left", "right"]),
    ]);
  }
  const linesItem = (e: MouseEvent, at: Cell, why: string | null, inside: boolean): MenuItem => ({
    label: "Rows and columns…",
    hint: why || !inside ? undefined : `row ${at.y}, column ${at.x}`,
    disabled: !!why || !inside,
    run: () => lineMenu(e, at),
  });

  /** Whether a selection goes through the slices, to change; nothing on a flat sprite. */
  const throughItem = (): MenuItem[] =>
    editor.sprite.slices?.length
      ? [
          {
            label: goesThrough() ? `Select on this ${sliceWord()} only` : "Select through",
            hint: noThrough() ?? "⇧M",
            disabled: !!noThrough(),
            run: toggleThrough,
          },
        ]
      : [];

  function canvasMenu(e: MouseEvent) {
    // The rotate bar's degree field lives inside this pane: a text field keeps
    // the browser's menu even here.
    if (typing(e.target)) return;
    if (rightDrew) {
      rightDrew = false;
      e.preventDefault();
      return;
    }
    if (perspective.on) {
      e.preventDefault();
      openMenu(e, "perspective brush", [
        { label: "Put the brush down", hint: "Esc", run: endPerspective },
      ]);
      return;
    }
    // The turn owns the canvas, and every item here would act on a preview.
    if (turning.on) {
      e.preventDefault();
      return;
    }
    // Playing owns it too, and answers with the verbs that apply to a sprite in
    // motion rather than with a menu of tools that are inert behind it.
    if (editor.playing) {
      e.preventDefault();
      openMenu(e, editor.animation ? `playing · ${editor.animation}` : "playing", [
        { label: "Stop", run: () => setPlaying(false) },
        { label: "Rewind", run: rewind },
        ...(editor.animation
          ? [
              {
                label: "Play the whole strip",
                run: () => (editor.animation = null),
              } satisfies MenuItem,
            ]
          : []),
      ]);
      return;
    }
    const s = stageAt(e);
    // The surround: at low zoom most of the pane is outside the stage box, and
    // the verbs that need no cell still apply there.
    if (!s) {
      const name = gridName();
      const why = readOnly();
      openMenu(e, name, [
        { label: "Select all", disabled: !!why, run: selectAll },
        ...throughItem(),
        ...wholeTurnItems(name, why),
        perspectiveItem(why),
        { kind: "separator" },
        playItem(),
        loupeItem(),
        { label: "Fit to window", hint: "0", run: fitView },
        ...(hasSelection() ? [{ label: "Deselect", run: clearSelection } satisfies MenuItem] : []),
        ...markItems(null),
      ]);
      return;
    }
    const p = { x: s.x - origin.x, y: s.y - origin.y };
    const inside = p.x >= 0 && p.y >= 0 && p.x < node.w && p.y < node.h;
    const where = gridName();
    const why = readOnly();
    const items: MenuItem[] = [];

    // With nothing selected, cut and copy take the whole frame — the same as
    // the keys, so the menu is not a second opinion about what ⌘C does.
    const size = hasSelection()
      ? sizeOf(selection.x1 - selection.x0 + 1, selection.y1 - selection.y0 + 1)
      : `frame ${frameOf(editor.path, node) + 1}`;
    const noun = hasSelection() ? "" : " frame";
    items.push(
      { label: `Cut${noun}`, hint: why ? undefined : size, disabled: !!why, run: cutSelection },
      { label: `Copy${noun}`, hint: size, run: copySelection },
    );
    const stamp = clipboard.stamp?.cells.length ? clipboard.stamp : null;
    items.push({
      label: "Paste here",
      hint: why
        ? undefined
        : stamp
          ? sizeOf(stamp.w, stamp.h, !!clipboard.deep && goesThrough())
          : "nothing copied",
      disabled: !!why || !inside || !stamp,
      run: () => pasteClipboard(inside ? p : undefined),
    });
    items.push(perspectiveItem(why), linesItem(e, p, why, inside));
    if (hasSelection()) {
      items.push({
        label: "Delete",
        disabled: !!why,
        danger: true,
        run: deleteSelection,
      });
      items.push({ kind: "separator" });
      items.push({ label: "Flip horizontal", disabled: !!why, run: () => flipSelection("h") });
      items.push({ label: "Flip vertical", disabled: !!why, run: () => flipSelection("v") });
      items.push({ label: "Mirror…", disabled: !!why, run: openMirror });
      items.push({
        label: "Rotate…",
        hint: goesThrough() ? ONE_SLICE : undefined,
        disabled: !!why || goesThrough(),
        run: () => beginTurn(false),
      });
      items.push({
        label: "New part from this…",
        hint: goesThrough() ? `from this ${sliceWord()}` : undefined,
        disabled: !!why,
        run: openPartDialog,
      });
      items.push({ kind: "separator" });
      items.push({ label: "Deselect", run: clearSelection }, ...throughItem());
    } else {
      items.push({ label: "Select all", disabled: !!why, run: selectAll }, ...throughItem());
      const ch = inside ? (rowsInSight()[p.y]?.[p.x] ?? TRANSPARENT) : TRANSPARENT;
      if (ch !== TRANSPARENT) {
        items.push({
          label: `Select every ${ch}`,
          hint: why ? undefined : String(cellsOf(ch)),
          disabled: !!why,
          run: () => selectColourAt(p.x, p.y),
        });
      }
      items.push(playItem());
      items.push(loupeItem());
      items.push(...wholeTurnItems(where, why));
      // No selection, so offer the thing under the cursor instead.
      const found = nodeUnder(s);
      if (found && pathKey(found) !== pathKey(editor.path)) {
        items.push({ kind: "separator" });
        items.push({
          label: `Select ${found.join("/") || editor.sprite.name}`,
          run: () => selectNode(found),
        });
      }
    }
    items.push(...markItems(s));
    if (why) items.push({ kind: "separator" }, { label: why, disabled: true, run: () => {} });
    openMenu(e, where, items);
  }

  /** A cancelled pointer (an OS gesture taking over, a lost capture) must not
   *  commit, and must not leave a stale finger wedging a phantom pinch. */
  function cancel(e: PointerEvent) {
    fingers.up(e);
    letGo();
    toolDone();
  }

  const gestures = zoomAndPan(
    (factor, p) => zoomView(factor, at(p)),
    (dx, dy) => (panView(dx, dy), true),
  );

  function leave() {
    hover = over = null;
    if (!drag) editor.second = false;
  }

  // Space held = pan, the way every editor with a canvas does it.
  function keydown(e: KeyboardEvent) {
    alt = e.altKey;
    shift = e.shiftKey;
    takeSecond(e);
    const t = e.target as HTMLElement;
    if (e.code === "Space" && !(t?.tagName === "INPUT" || t?.isContentEditable)) {
      e.preventDefault();
      viewport.hand = true;
    }
  }
  const keyup = (e: KeyboardEvent) => {
    alt = e.altKey;
    shift = e.shiftKey;
    takeSecond(e);
    if (e.code === "Space") viewport.hand = false;
  };

  // A modifier held while the window loses focus never sends its keyup — ⌥-tab
  // away and the canvas would come back armed for a pick it was never asked for.
  const blur = () => {
    alt = shift = false;
    editor.second = false;
    viewport.hand = false;
  };

  const tool = $derived(TOOLS.find((t) => t.id === editor.tool));
  /** What else there is to do with the tool in hand, on this sprite. */
  const more = $derived(tool ? toolMore(tool) : []);

  /** Whether a click would sample rather than paint, for the cursor to say so
   *  before the click rather than after it. */
  const picking = $derived(
    editor.tool === "picker" || (alt && editor.tool !== "select" && editor.tool !== "move"),
  );

  const deep = $derived(inDepth());
  // Fit on load and on a pane resize — but never once the zoom has been touched
  // by hand, or the view would snap back mid-edit, nor while a part is being carried.
  $effect(() => {
    void box.w;
    void box.h;
    void deep;
    void viewport.paneW;
    void viewport.paneH;
    if (!viewport.manual && !placing) untrack(fitStage);
  });
  // Turning the tiles on or off refits even a hand-set view: the copies are
  // what was just asked to be seen.
  $effect(() => {
    void editor.tile;
    untrack(fitStage);
  });

  $effect(() => {
    const el = canvas;
    if (!el) return;
    el.width = size.w;
    el.height = size.h;
    const g = el.getContext("2d");
    if (!g) return;

    // Track every dependency the paint below reads.
    //
    // Not while a turn is previewing: the mode owns the surface, and a faint
    // copy of the neighbouring frame under a turned one reads as ONE frame
    // holding both — which is exactly what it looks like after Duplicate, where
    // the neighbour is the same art.
    const prev =
      editor.onion && editor.frame > 0 && drawable && !turning.on
        ? rowsIn(node, editor.frame - 1, shownVariant())
        : null;
    // Selecting through the slices, all that would come along is in sight.
    const rest = drawable && !turning.on ? seen : null;
    // In 3D the slice behind the cut is in sight itself.
    const beside =
      editor.neighbours && drawable && !turning.on && !rest && !lay ? neighbourSlices() : {};
    const pts = preview;
    const hint = aim?.shape ?? [];
    const mq = dragged;
    const ink = editor.tool === "eraser" ? TRANSPARENT : inkNow();
    // The variant changes what every cell looks like, and a playing cycle changes
    // it at every tick.
    const variant = shownVariant();
    void panels.underlay;
    void editor.hidden;
    void drawable;
    void borrowed;
    void editor.shown;
    void flashOn; // and the flash changes what the selection looks like

    g.clearRect(0, 0, el.width, el.height);
    // The frame behind, faint and washed cool: the reason multi-frame sprites
    // line up at all. The active node's own, because that is the strip being
    // drawn. Tinted rather than merely faint, as every animation tool since the
    // lightbox does it — a ghost in the art's own colours can be read as the
    // art, which after Duplicate it is. Both are the painter's business:
    // setting globalAlpha around the call did nothing, since paintRows sets it.
    if (prev) paintRows(g, opened(prev), node, origin.x, origin.y, variant, "ghost", 0.45);
    if (rest) paintRows(g, opened(rest), node, origin.x, origin.y, variant, "dim");
    if (beside.before)
      paintRows(g, opened(beside.before), node, origin.x, origin.y, variant, "ghost", 0.45);
    if (beside.after)
      paintRows(g, opened(beside.after), node, origin.x, origin.y, variant, "ghostNext", 0.45);
    paintShown(g, shown, -box.x, -box.y, variant, (path) =>
      pathKey(pathOf(path)) === pathKey(editor.path) ? held : panels.underlay,
    );
    // The brush as it would land, in the colours it would land in, clipped to
    // the node it can write to: the stamp a click is about to make.
    const stamp = perspective.on && hover && drawable ? perspectiveAt(hover) : null;
    if (stamp) {
      g.globalAlpha = 0.85;
      for (let y = 0; y < stamp.h; y++) {
        for (let x = 0; x < stamp.w; x++) {
          const ch = stamp.rows[y][x];
          const nx = stamp.x + x;
          const ny = stamp.y + y;
          if (ch === TRANSPARENT || nx < 0 || ny < 0 || nx >= node.w || ny >= node.h) continue;
          g.fillStyle = stamp.palette[ch];
          g.fillRect(origin.x + nx, origin.y + ny, 1, 1);
        }
      }
      g.globalAlpha = 1;
    }
    // Preview sits on top at full strength — it is about to be real.
    const drawnIn = ink === TRANSPARENT ? "#ffffff" : (cellColour(node, ink, variant) ?? "#ffffff");
    const sketch = (cells: [number, number][], alpha: number) => {
      g.globalAlpha = alpha;
      g.fillStyle = drawnIn;
      for (const [x, y] of cells) g.fillRect(origin.x + x, origin.y + y, 1, 1);
      g.globalAlpha = 1;
    };
    if (pts.length && drawable) sketch(pts, 0.75);
    // Where Fill would go, and no more than that: it is there for as long as the tool is in hand.
    if (fills.length) sketch(fills, 0.4);

    const tint = (colour: string, cells: Iterable<Cell>, w = 1, h = 1) => {
      for (const { x, y } of cells) {
        // White shows on art and not on a light backdrop, so there it has a shade under it.
        if (backdrop.now === "light") {
          g.globalCompositeOperation = "destination-over";
          g.fillStyle = "rgba(30,60,110,0.3)";
          g.fillRect(x, y, w, h);
          g.globalCompositeOperation = "source-over";
        }
        g.fillStyle = colour;
        g.fillRect(x, y, w, h);
      }
    };

    // The selection, drawn as tinted CELLS rather than as an outline: a flood
    // selection is rarely box-shaped, and the outline of its bounds would claim
    // it holds pixels it does not. The bounds get a dashed frame in the DOM on
    // top of this, which is what makes the extent readable at low zoom.
    // What a click would take, before it takes it. Fainter than the selection
    // itself by a wide margin: this is a hint, and it moves with every pixel of
    // cursor travel, so it has to stay out of the way of the art.
    // Cool rather than white, so a hover is never mistaken for a selection: one
    // is what you would get, the other is what you have.
    if (hint.length)
      tint(
        "rgba(150,205,255,0.16)",
        hint.map(([x, y]) => ({ x: x - box.x, y: y - box.y })),
      );
    if (images.length)
      tint(
        "rgba(150,205,255,0.3)",
        images.map(([x, y]) => ({ x: origin.x + x, y: origin.y + y })),
      );
    const sel = selection.cells;
    if (sel.size && drawable && !opens) {
      tint(
        flashOn ? "rgba(255,255,255,0.5)" : "rgba(255,255,255,0.15)",
        [...sel.keys()].map((k) => {
          const [sx, sy] = k.split(",").map(Number);
          return { x: origin.x + sx, y: origin.y + sy };
        }),
      );
    }
    // The box being dragged out, before it is a selection.
    if (mq) tint("rgba(255,255,255,0.22)", [mq], mq.w, mq.h);
  });

  // The tiling preview: the art as a consumer draws it — no underlay, no
  // marquee, no hint — three by three, on the frame the stage is showing.
  $effect(() => {
    const el = tiles;
    if (!el || !editor.tile) return;
    el.width = size.w * 3;
    el.height = size.h * 3;
    const g = el.getContext("2d");
    if (!g) return;
    const all = shownOn(stand, slice, shownVariant());
    g.clearRect(0, 0, el.width, el.height);
    // Not the middle: the stage is drawn there, and a copy under it would show
    // through every see-through colour and every dimmed part.
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < 3; i++) {
        if (i !== 1 || j !== 1)
          paintShown(g, all, i * size.w - box.x, j * size.h - box.y, shownVariant());
      }
    }
  });

  const onGrid = ([x, y]: [number, number]) => x >= 0 && y >= 0 && x < node.w && y < node.h;

  /** Points the current drag would paint, or with ⇧ a press of a freehand tool: drawn as an overlay, not
   *  committed. */
  const preview = $derived.by(() => {
    const busy = drag || picking || turning.on || perspective.on || editor.playing;
    const joins = shift && !busy && isFreehand(editor.tool);
    const from = joins ? lastEnd() : isShape(editor.tool) ? drag : null;
    if (!from || !hover) return [];
    const cells = strokePoints(editor.tool, from, hover, shift).filter(onGrid);
    return [...cells, ...imagesHere(cells)];
  });

  /** The cells a press would paint: the brush on the cell under the pointer, as much as is on the grid. */
  const brushed = $derived.by(() => {
    if (!hover) return null;
    const size = picking ? 1 : brushSize();
    const [x, y] = [hover.x, hover.y].map((n) => Math.max(0, n + brushStart(size)));
    const [right, bottom] = [hover.x, hover.y].map((n) => n + brushStart(size) + size);
    return { x, y, w: Math.min(node.w, right) - x, h: Math.min(node.h, bottom) - y };
  });

  /** The mirror images of the cell under a tool that draws, or of what is selected. */
  const images = $derived.by(() => {
    if (!drawable || turning.on || perspective.on) return [];
    if (SELECTING.includes(editor.tool)) return imagesHere(cellsNow());
    if (!brushed || picking || editor.tool === "mark") return [];
    const { x, y, w, h } = brushed;
    return imagesHere(rectPoints(x, y, x + w - 1, y + h - 1, true));
  });

  /** The box being dragged out, on the stage: Select's only where there is grid to select. */
  const dragged = $derived.by(() => {
    if (!marquee) return null;
    const { from, to } = marquee;
    if (editor.tool === "move") {
      const [x, y] = [Math.min(from.x, to.x), Math.min(from.y, to.y)];
      return { x, y, w: Math.abs(to.x - from.x) + 1, h: Math.abs(to.y - from.y) + 1 };
    }
    const b = boxOn(from, to);
    return b && { x: origin.x + b.x0, y: origin.y + b.y0, w: b.x1 - b.x0 + 1, h: b.y1 - b.y0 + 1 };
  });

  /** The node that a press with Move would take hold of. */
  const under = $derived.by(() => {
    if (editor.tool !== "move" || !over || marquee || moving || placing) return null;
    if (turning.on || perspective.on || editor.playing || carries) return null;
    return nodeUnder(over);
  });

  /** What Fill would colour under the pointer. */
  const fills = $derived.by(() => {
    if (editor.tool !== "fill" || !hover || !drawable || picking) return [];
    return turning.on || perspective.on ? [] : fillPreview(hover.x, hover.y);
  });

  /** What Move would take, under the pointer: a part's box, or a shape in the sprite's own
   *  cells. Seen before the click it costs nothing; seen after, an undo — and where two
   *  shapes touch by a corner, the pixel between them shows only like this. */
  const aim = $derived.by(() => {
    const path = under;
    if (!path || !over || editor.picked.includes(pathKey(path))) return null;
    if (!isPart(path)) {
      const drawn = gridAt(sprite, slice)?.frames[frameOf(base, sprite)];
      const rows = seen ?? (decalsNow() ? rowsInSight() : drawn) ?? [];
      return { shape: shapePoints(rows, over.x + box.x, over.y + box.y), part: null };
    }
    const at = partBox(path);
    return at && { shape: [], part: { ...at, x: at.x - box.x, y: at.y - box.y } };
  });

  /** What the Mark tool would lay: lines through the cell under the pointer, or the line dragged. */
  const nextMark = $derived.by(() => {
    if (editor.tool !== "mark" || alt || turning.on || perspective.on || editor.playing)
      return null;
    if (wiping) return null;
    if (!marking) return over && { cells: [onSprite(over)], cross: true };
    const cells = lineOf(marking.from, marking.to);
    return { cells, cross: cells.length === 1 };
  });

  /** The cell under the pointer, in the colour a tool that draws would give it. In 3D for any tool, as
   *  the grid is seen at an angle there. */
  const pointed = $derived.by(() => {
    if (!brushed || !drawable || marquee || moving || editor.tool === "mark") return null;
    const draws = !picking && DRAWING.includes(editor.tool);
    if (!lay && (SELECTING.includes(editor.tool) || turning.on || perspective.on)) return null;
    const ink = inkNow() === TRANSPARENT ? null : cellColour(node, inkNow(), shownVariant());
    const { x, y, w, h } = brushed;
    return { x: x + origin.x, y: y + origin.y, w, h, fill: (draws && ink) || "none" };
  });

  /** Whether a press would carry the selection rather than start a box. */
  const carries = $derived.by(
    () =>
      SELECTING.includes(editor.tool) &&
      drawable &&
      !!hover &&
      !marquee &&
      isSelected(hover.x, hover.y),
  );

  /** The pointer over the grid: what a press there would do. */
  const cursor = $derived.by(() => {
    if (panning) return "grabbing";
    if (viewport.hand) return "grab";
    if (editor.playing || turning.on) return "default";
    if (perspective.on) return "crosshair";
    if (carries || moving || placing || under) return "move";
    if (editor.tool === "move") return "default";
    if (editor.tool === "mark" && !alt) return "crosshair";
    if (!drawable) return "not-allowed";
    return POINTERS[picking ? "picker" : editor.tool] ?? "crosshair";
  });
</script>

<svelte:window onkeydown={keydown} onkeyup={keyup} onblur={blur} />

<div
  class="pane"
  bind:this={pane}
  bind:clientWidth={viewport.paneW}
  bind:clientHeight={viewport.paneH}
  class:panning={panning || viewport.hand}
  class:orbits={isTurned()}
  style:--pointer={cursor}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={cancel}
  onpointerleave={leave}
  oncontextmenu={canvasMenu}
  ondblclick={deeper}
  {...gestures}
  role="application"
  aria-label="Sprite canvas"
>
  <div
    class="stage"
    class:backdrop={!lay}
    class:laid={!!lay}
    class:away={!!space.view && !lay}
    style:width={`${size.w * px}px`}
    style:height={`${size.h * px}px`}
    style:transform={lay
      ? `translate(${lay.tx}px, ${lay.ty}px) matrix(${lay.a}, ${lay.b}, ${lay.c}, ${lay.d}, ${lay.e * px}, ${lay.f * px})`
      : `translate(-50%, -50%) translate(${viewport.tx + ((size.w - box.w) * px) / 2}px, ${viewport.ty + ((size.h - box.h) * px) / 2}px)`}
    style:--cell={`${px}px`}
    class:grid={editor.grid && px >= 6 && !editor.playing}
  >
    {#if editor.tile && !lay}
      <!-- The stage, wrapped: eight copies round it, the one in the middle
           under the real canvas. Behind it, so nothing here is ever drawn on. -->
      <canvas bind:this={tiles} class="tiles" data-testid="tiles"></canvas>
    {/if}
    <canvas bind:this={canvas} data-testid="canvas"></canvas>
    {#each editor.playing || opens ? [] : ghosts as g (g.key)}
      <!-- A part with nothing drawn in it yet. Faint, and never over the art:
           by definition there is none of its own there to hide. -->
      <div
        class="empty"
        class:on={g.key === pathKey(editor.path)}
        style:left={`${g.x * px}px`}
        style:top={`${g.y * px}px`}
        style:width={`${g.w * px}px`}
        style:height={`${g.h * px}px`}
      ></div>
    {/each}
    {#if editor.path.length && !nodeHidden && !editor.playing && !(lay && partAt(editor.path))}
      <!-- Where painting is possible — or, for a borrowed part, simply what is
           selected. Only for a part: when the sprite itself is what you are
           drawing, its box IS the canvas and outlining it says nothing. In 3D a part
           has its box in depth. -->
      <div
        class="node"
        class:borrowed
        style:left={`${origin.x * px}px`}
        style:top={`${origin.y * px}px`}
        style:width={`${(node.w + (opens?.line === "column" ? 1 : 0)) * px}px`}
        style:height={`${(node.h + (opens?.line === "row" ? 1 : 0)) * px}px`}
      ></div>
    {/if}
    {#each editor.playing || opens ? [] : company as c (c.key)}
      <div
        class="node"
        class:borrowed={c.borrowed}
        style:left={`${c.x * px}px`}
        style:top={`${c.y * px}px`}
        style:width={`${c.w * px}px`}
        style:height={`${c.h * px}px`}
      ></div>
    {/each}
    {#if aim?.part}
      <div
        class="node aim"
        style:left={`${aim.part.x * px}px`}
        style:top={`${aim.part.y * px}px`}
        style:width={`${aim.part.w * px}px`}
        style:height={`${aim.part.h * px}px`}
      ></div>
    {/if}
    {#if hasSelection() && drawable && !opens}
      <!-- The extent, as a marching outline. Sits outside the cells by a hair so
           it never hides the edge pixels it is describing. -->
      <div
        class="ants"
        class:floating={pasteFloating()}
        style:left={`${(origin.x + selection.x0) * px}px`}
        style:top={`${(origin.y + selection.y0) * px}px`}
        style:width={`${(selection.x1 - selection.x0 + 1) * px}px`}
        style:height={`${(selection.y1 - selection.y0 + 1) * px}px`}
      ></div>
    {/if}
    {#if !opens}
      <MirrorLines {box} />
      <Marks {box} next={nextMark} />
    {/if}
    {#each lines as l (l.kind)}
      <div
        class="line {l.kind}"
        style:left={`${l.x * px}px`}
        style:top={`${l.y * px}px`}
        style:width={`${l.w * px}px`}
        style:height={`${l.h * px}px`}
      ></div>
    {/each}
    {#if pointed}
      <svg
        class="pointed"
        viewBox={`0 0 ${box.w} ${box.h}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {#each ["halo", ""] as part (part)}
          <rect
            class={part}
            x={pointed.x}
            y={pointed.y}
            width={pointed.w}
            height={pointed.h}
            fill={part ? undefined : pointed.fill}
          />
        {/each}
      </svg>
    {/if}
    <TurnHandles {canvas} {box} {origin} {px} {node} />
    <PlaneHandles {canvas} {box} {origin} {px} {node} />
  </div>
  <Turned />

  <div class="foot">
    <p>
      {node.w}×{node.h} · ×{Math.round(px * 10) / 10}
      {#if bodyPath().length && !nodeHidden}· {nodeName(editor.path)}{/if}
      {#if seen}· selects on {gridsNow().length} {sliceWord()}s{/if}
      {#if editor.playing}· frame {surfaceFrame + 1}/{node.frames.length}
      {:else if hover}· {hover.x},{hover.y}{/if}
    </p>
    <!-- What else the tool in hand does, which only its tooltip would say otherwise. -->
    {#if isTurned()}
      <p class="more" data-testid="more">
        3D: {partAt(editor.path)
          ? "< and > move the cut · arrows move the part, ⌥↑ and ⌥↓ in depth · drag to turn the sprite"
          : lay
            ? "draw on the cut · drag beside it to turn the sprite"
            : space.cut
              ? "drag to turn the cut toward you, to draw on it"
              : "drag to turn the sprite · < and > step through its layers, cut open to draw on"}
      </p>
    {:else if more.length && !editor.playing && !turning.on && !perspective.on}
      <p class="more" data-testid="more">
        {tool && toolNow(tool).label}: {more.map(([press, does]) => `${press} ${does}`).join(" · ")}
      </p>
    {/if}
  </div>

  <!-- Chrome over the art: the loupe is always available, the bars belong to the
       modes that put them there. -->
  <Loupe />
  <AxisControl />
  <PlayBar />
  <RotateBar />
  <PerspectiveBar />
</div>

<style>
  .pane {
    position: relative;
    overflow: hidden;
    touch-action: none; /* the gestures are ours */
    background: var(--around);
  }
  .pane.orbits {
    cursor: move;
  }
  .pane.panning {
    cursor: var(--pointer);
  }
  /* Faded a little, so the stage — the one drawn on — stands out from its
     copies, and a seam still reads straight across them. */
  .tiles {
    opacity: 0.6;
    position: absolute;
    left: -100%;
    top: -100%;
    width: 300%;
    height: 300%;
    image-rendering: pixelated;
    pointer-events: none;
  }
  .stage {
    position: absolute;
    left: 50%;
    top: 50%;
    /* Drawn by the container, so the canvas itself stays a plain sprite with real alpha. */
    --check: 12px;
    box-shadow: 0 0 0 1px var(--halo-border);
  }
  /* On the cut, over the picture of the sprite in 3D. */
  .stage.laid {
    z-index: 1;
    transform-origin: 0 0;
    box-shadow: none;
  }
  .pointed {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
  }
  .pointed rect {
    stroke: #fff;
    stroke-width: 2px;
    vector-effect: non-scaling-stroke;
  }
  /* Under the white a dark one, so it shows on light art too. */
  .pointed .halo {
    fill: none;
    stroke: rgba(0, 0, 0, 0.7);
    stroke-width: 4px;
  }
  /* Behind that picture. */
  .stage.away {
    pointer-events: none;
  }
  /* Twice: under the art in the backdrop's own line, and over it in white. */
  .stage.grid::before,
  .stage.grid::after {
    --grid: var(--line);
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
    background-image:
      repeating-linear-gradient(to right, var(--grid) 0 1px, transparent 1px var(--cell)),
      repeating-linear-gradient(to bottom, var(--grid) 0 1px, transparent 1px var(--cell));
  }
  .stage.grid::after {
    --grid: rgb(255 255 255 / 0.13);
  }
  /* An empty part, as a hatched box: there is nothing else to see it by, and it
     has to read as "a space waiting for pixels" rather than as art. */
  .empty {
    position: absolute;
    pointer-events: none;
    border: 1px solid rgb(var(--aid) / 0.3);
    background: repeating-linear-gradient(45deg, rgb(var(--aid) / 0.07) 0 4px, transparent 4px 8px);
  }
  .empty.on {
    border-color: rgb(var(--aid) / 0.7);
    background: repeating-linear-gradient(45deg, rgb(var(--aid) / 0.16) 0 4px, transparent 4px 8px);
  }
  /* The active node's own box. Quiet — it is a boundary, not a selection, and it
     is on screen the whole time a part is being drawn. */
  .node {
    position: absolute;
    pointer-events: none;
    outline: 1px solid rgb(var(--aid) / 0.45);
    outline-offset: 0;
  }
  /* Dashed, the same way the tree dashes a borrowed row and its picture: one
     word for one thing, wherever it is said. Not a different colour — the
     colour is already busy saying which node is active. */
  .node.borrowed {
    outline: 1px dashed rgb(var(--aid) / 0.75);
  }
  /* A row or a column the menu is about: the one pointed at, one that would be put in, greyed as it is
     not there yet, and one that would go. */
  .line {
    position: absolute;
    pointer-events: none;
    outline: 2px solid rgb(var(--aid) / 0.9);
    background: rgb(var(--aid) / 0.25);
  }
  .line.new {
    outline: 1px dashed rgb(128 128 128);
    background:
      repeating-linear-gradient(45deg, rgb(128 128 128 / 0.55) 0 4px, transparent 4px 8px),
      rgb(128 128 128 / 0.4);
  }
  .line.gone {
    outline-color: var(--halo-error);
    background: color-mix(in srgb, var(--halo-error) 35%, transparent);
  }
  /* What a click would take: tinted as a shape under the pointer is. */
  .node.aim {
    background: rgb(var(--aid) / 0.16);
  }
  /* Marching ants: four dashed gradients, one per edge, with the dash phase
     animated. The box itself must not move a hair — it is describing which cells
     are selected — so what travels is the pattern, not the element. */
  .ants {
    --ant: #fff;
    position: absolute;
    pointer-events: none;
    background-image:
      repeating-linear-gradient(to right, var(--ant) 0 3px, transparent 3px 6px),
      repeating-linear-gradient(to right, var(--ant) 0 3px, transparent 3px 6px),
      repeating-linear-gradient(to bottom, var(--ant) 0 3px, transparent 3px 6px),
      repeating-linear-gradient(to bottom, var(--ant) 0 3px, transparent 3px 6px);
    background-size:
      100% 1px,
      100% 1px,
      1px 100%,
      1px 100%;
    background-position:
      0 0,
      0 100%,
      0 0,
      100% 0;
    background-repeat: no-repeat;
    filter: drop-shadow(0 0 1px rgba(0, 0, 0, 0.9));
    animation: crawl 0.5s linear infinite;
  }
  /* A block that is still floating over what it landed on. Accent rather than
     white, on the one surface where accent is not already spoken for — blue says
     which node, white says what is selected, and this is a third thing: selected
     AND not yet yours. The chip in the status bar is what names it; this is only
     where. */
  .ants.floating {
    --ant: var(--halo-accent);
  }
  @keyframes crawl {
    to {
      background-position:
        6px 0,
        -6px 100%,
        0 -6px,
        100% 6px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .ants {
      animation: none;
    }
  }
  canvas {
    /* Positioned, so the tiles behind it (absolute, earlier) stay behind it. */
    position: relative;
    display: block;
    width: 100%;
    height: 100%;
    image-rendering: pixelated;
    touch-action: none;
    cursor: var(--pointer);
  }
  .foot {
    position: absolute;
    z-index: 1;
    inset: auto 0.6rem 0.4rem;
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    font-variant-numeric: tabular-nums;
    color: var(--said);
    font-size: 0.8rem;
    white-space: nowrap;
    pointer-events: none;
  }
  .foot p {
    margin: 0;
  }
  .foot .more {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--said-quiet);
    font-size: 0.72rem;
  }
</style>
