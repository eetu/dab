// Select and Move on a sprite's own pixels, driven through the canvas the way a hand
// drives them.
//
// What is only checkable here is the gesture split: Move takes the shape under the
// pointer and carries it in one press, Select draws a box, and a press inside a
// selection carries it with either. The block operations themselves (lift, put down)
// are tested in the format package, where they live.
import { slicePath } from "dab-core";
import { mount, unmount } from "svelte";
import { beforeEach, expect, test } from "vitest";

import App from "../App.svelte";
import {
  clearSelection,
  copySelection,
  deleteSelection,
  editor,
  floating,
  hasSelection,
  loadSprite,
  nudgeSelection,
  paint,
  pasteClipboard,
  pasteFloating,
  selectAll,
  selection,
  selectNode,
  setTool,
  undoEdit,
} from "../lib/editor.svelte";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A 8×6 sprite with a 2×2 red block at (1,1) and a single pixel at (6,4). */
const sprite = () => ({
  name: "blocks",
  w: 8,
  h: 6,
  palette: { R: "#ff0000", B: "#0000ff" },
  frames: [["........", ".RR.....", ".RR.....", "........", "......B.", "........"]],
});

async function mountApp() {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0";
  document.body.appendChild(host);
  const app = mount(App, { target: host });
  await sleep(40);
  loadSprite(structuredClone(sprite()), "blocks.json");
  editor.tool = "select";
  clearSelection();
  await sleep(60);
  return {
    host,
    stop: () => {
      unmount(app);
      host.remove();
    },
  };
}

function centre(host: HTMLElement, x: number, y: number) {
  const canvas = host.querySelector("[data-testid=canvas]");
  if (!canvas) throw new Error("no canvas");
  const r = canvas.getBoundingClientRect();
  return {
    clientX: r.left + ((x + 0.5) / editor.sprite.w) * r.width,
    clientY: r.top + ((y + 0.5) / editor.sprite.h) * r.height,
  };
}

/** Press, optionally travel through the given cells, release. */
async function drag(host: HTMLElement, path: [number, number][]) {
  const canvas = host.querySelector("[data-testid=canvas]")!;
  const base = { bubbles: true, pointerId: 1, pointerType: "mouse", button: 0 };
  canvas.dispatchEvent(new PointerEvent("pointerdown", { ...base, ...centre(host, ...path[0]) }));
  for (const step of path.slice(1)) {
    canvas.dispatchEvent(new PointerEvent("pointermove", { ...base, ...centre(host, ...step) }));
    await sleep(10);
  }
  const last = path[path.length - 1];
  canvas.dispatchEvent(new PointerEvent("pointerup", { ...base, ...centre(host, ...last) }));
  await sleep(30);
}

/** A click with Move, which takes the shape there; Select is armed again after it. */
async function pick(x: number, y: number) {
  setTool("move");
  await drag(app.host, [[x, y]]);
  setTool("select");
}

const rows = () => editor.sprite.frames[0];

let app: { host: HTMLElement; stop: () => void };
beforeEach(async () => {
  app = await mountApp();
  return () => app.stop();
});

test("a click picks the connected shape under it", async () => {
  await pick(1, 1);
  expect(hasSelection()).toBe(true);
  // The 2×2 block, and nothing else.
  expect(selection.cells.size).toBe(4);
  expect([selection.x0, selection.y0, selection.x1, selection.y1]).toEqual([1, 1, 2, 2]);
});

test("a click ignores colour: one shape, however many colours are in it", async () => {
  loadSprite(
    {
      name: "mixed",
      w: 8,
      h: 6,
      palette: { R: "#ff0000", B: "#0000ff" },
      frames: [["........", ".RRB....", ".RBB....", "........", "......B.", "........"]],
    },
    "mixed.json",
  );
  editor.tool = "select";
  await sleep(60);
  await pick(1, 1);
  // Six cells across two colours — and NOT the lone pixel at (6,4), which is a
  // different shape however much it shares a colour with this one.
  expect(selection.cells.size).toBe(6);
  expect([selection.x0, selection.y0, selection.x1, selection.y1]).toEqual([1, 1, 3, 2]);
});

test("a click on empty space drops the selection rather than selecting nothing", async () => {
  await pick(1, 1);
  expect(hasSelection()).toBe(true);
  await pick(5, 5);
  expect(hasSelection()).toBe(false);
});

test("a drag picks the box it drew", async () => {
  await drag(app.host, [
    [4, 3],
    [6, 4],
  ]);
  expect(selection.cells.size).toBe(6); // 3 wide, 2 tall
  expect([selection.x0, selection.y0, selection.x1, selection.y1]).toEqual([4, 3, 6, 4]);
});

test("dragging a selection moves its pixels, and the whole drag is one undo", async () => {
  await pick(1, 1); // pick the block
  const before = rows().join("\n");
  await drag(app.host, [
    [1, 1],
    [2, 1],
    [3, 1],
  ]);
  // Moved two to the right: the old cells are transparent, the new ones red.
  expect(rows()[1]).toBe("...RR...");
  expect(rows()[2]).toBe("...RR...");
  // And the marquee travelled with it.
  expect([selection.x0, selection.x1]).toEqual([3, 4]);
  undoEdit();
  expect(rows().join("\n")).toBe(before);
});

test("a moved block leaves nothing behind, holes included", async () => {
  // Select a box bigger than the shape, so the block carries transparent cells.
  await drag(app.host, [
    [0, 0],
    [3, 3],
  ]);
  await drag(app.host, [
    [1, 1],
    [1, 2],
    [1, 3],
  ]);
  // The block moved down two: row 1 is empty, rows 3 and 4 hold it.
  expect(rows()[1]).toBe("........");
  expect(rows()[3]).toBe(".RR.....");
  expect(rows()[4]).toBe(".RR...B.");
});

test("delete clears the selected cells only", async () => {
  await pick(1, 1);
  deleteSelection();
  expect(rows()[1]).toBe("........");
  expect(rows()[4]).toBe("......B."); // the lone pixel is untouched
});

test("copy and paste puts the block down where the selection is", async () => {
  await pick(1, 1);
  copySelection();
  // Move the marquee to an empty patch and paste there.
  await drag(app.host, [
    [5, 0],
    [6, 1],
  ]);
  pasteClipboard();
  expect(rows()[0]).toBe(".....RR.");
  expect(rows()[1]).toBe(".RR..RR.");
  // The paste is selected, ready to be dragged.
  expect([selection.x0, selection.y0]).toEqual([5, 0]);
});

test("a pasted block floats: dragging it off puts back what it covered", async () => {
  await pick(1, 1);
  copySelection();
  // Land it squarely on the lone blue pixel at (6,4).
  pasteClipboard({ x: 5, y: 4 });
  expect(rows()[4]).toBe(".....RR.");
  // Shove it up two. The pixel it was sitting on is not a casualty of having
  // been passed over — a paste is not yours until you let go of it.
  await drag(app.host, [
    [5, 4],
    [5, 3],
    [5, 2],
  ]);
  expect(rows()[2]).toBe(".RR..RR.");
  expect(rows()[4]).toBe("......B.");
  // And the whole thing — landing and shoving — is one undo.
  undoEdit();
  expect(rows()[2]).toBe(".RR.....");
  expect(rows()[4]).toBe("......B.");
});

test("a pasted box does not punch its empty corners into what it lands on", async () => {
  // A box round the 2×2 block, one cell of margin: it carries transparency.
  await drag(app.host, [
    [0, 0],
    [3, 3],
  ]);
  copySelection();
  clearSelection();
  // Drop it so the blue pixel at (6,4) falls under one of the empty cells.
  pasteClipboard({ x: 3, y: 2 });
  expect(rows()[3]).toBe("....RR..");
  expect(rows()[4]).toBe("....RRB."); // the B is under a gap, and shows through
});

test("a floating paste says so, in the status bar and on the marquee", async () => {
  expect(floating.on).toBe(false);
  await pick(1, 1);
  copySelection();
  expect(app.host.querySelector("[data-testid=afloat]")).toBeNull();

  pasteClipboard({ x: 5, y: 4 });
  await sleep(40);
  expect(floating.on).toBe(true);
  const chip = app.host.querySelector("[data-testid=afloat]");
  expect(chip?.textContent).toContain("Floating");
  // The ants agree with the chip: one statement, said in two places.
  expect(app.host.querySelector(".ants")?.classList.contains("floating")).toBe(true);

  // Drop puts it down where it sits and stops saying anything. The marquee
  // stays: letting go of the float is not letting go of the selection.
  (chip?.querySelector("button") as HTMLButtonElement).click();
  await sleep(40);
  expect(floating.on).toBe(false);
  expect(hasSelection()).toBe(true);
  expect(app.host.querySelector("[data-testid=afloat]")).toBeNull();
  expect(app.host.querySelector(".ants")?.classList.contains("floating")).toBe(false);
  // And it really is baked: moving it now leaves the hole a move leaves.
  await drag(app.host, [
    [5, 4],
    [5, 2],
  ]);
  expect(rows()[4]).toBe("........");
});

test("a move does not claim to be floating — nothing is under it to lose", async () => {
  await pick(1, 1);
  await drag(app.host, [
    [1, 1],
    [3, 1],
  ]);
  await sleep(30);
  expect(floating.on).toBe(false);
  expect(app.host.querySelector("[data-testid=afloat]")).toBeNull();
});

test("drawing lets go of a floating paste, and the stroke survives a nudge", async () => {
  await pick(1, 1);
  copySelection();
  pasteClipboard({ x: 5, y: 4 });
  expect(floating.on).toBe(true);
  // Draw over the pasted block. Keeping the float here would leave the next
  // nudge stamping onto a base taken BEFORE the stroke, rubbing it out.
  editor.tool = "pencil";
  editor.ink = "B";
  paint([[5, 4]], true);
  expect(floating.on).toBe(false);
  expect(rows()[4]).toBe(".....BR.");
  editor.tool = "select";
  nudgeSelection(0, -2);
  expect(rows()[2]).toBe(".RR..BR.");
});

const key = (k: string, opts: KeyboardEventInit = {}) =>
  window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...opts }));

/** The blocks sprite with a blank second frame — the strip a copy-forward fills. */
function twoFrames() {
  const s = sprite();
  loadSprite({ ...s, frames: [s.frames[0], s.frames[0].map(() => "........")] }, "blocks.json");
}

test("with nothing selected, copy takes the whole frame and paste lines it up", async () => {
  twoFrames();
  key("c", { metaKey: true });
  expect(editor.status).toBe("copied frame 1");
  key(".");
  key("v", { metaKey: true });
  expect(editor.sprite.frames[1]).toEqual(editor.sprite.frames[0]);
  expect(editor.tool).toBe("select");
  expect(pasteFloating()).toBe(true);
});

test("copying an empty frame says so instead of loading a paste of nothing", async () => {
  twoFrames();
  editor.frame = 1;
  expect(copySelection()).toBe(false);
  expect(editor.statusBad).toBe(true);
});

test("cut with nothing selected empties the frame, in one undo", async () => {
  key("x", { metaKey: true });
  expect(rows().every((r) => r === "........")).toBe(true);
  undoEdit();
  expect(rows()[1]).toBe(".RR.....");
});

test("a selection copied, then pasted with nothing selected, lands where it came from", async () => {
  await pick(1, 1);
  copySelection();
  clearSelection();
  pasteClipboard();
  expect([selection.x0, selection.y0]).toEqual([1, 1]);
});

test("picking another tool lets go of the selection, and bakes a paste", async () => {
  await pick(1, 1);
  copySelection();
  pasteClipboard({ x: 5, y: 4 });
  key("b");
  expect(editor.tool).toBe("pencil");
  expect(hasSelection()).toBe(false);
  expect(floating.on).toBe(false);
  expect(rows()[4]).toBe(".....RR."); // baked, not cancelled
});

test("anything that selects arms the select tool, unless Move is", async () => {
  setTool("pencil");
  selectAll();
  expect(editor.tool).toBe("select");
  setTool("move");
  expect(hasSelection(), "the two share it").toBe(true);
  selectAll();
  expect(editor.tool).toBe("move");
});

test("Move takes the shape under the pointer and carries it, in one press and one undo", async () => {
  setTool("move");
  const before = rows().join("\n");
  await drag(app.host, [
    [1, 1],
    [3, 2],
    [4, 3],
  ]);
  expect(rows()).toEqual(["........", "........", "........", "....RR..", "....RRB.", "........"]);
  // A click on it keeps hold of the block, rather than of what it has come to touch.
  await drag(app.host, [[4, 3]]);
  expect(selection.cells.size).toBe(4);
  undoEdit();
  expect(rows().join("\n")).toBe(before);
});

test("Escape mid-drag puts the block back where this drag took it from, marquee and all", async () => {
  const canvas = app.host.querySelector("[data-testid=canvas]")!;
  const point = (type: string, x: number, y: number) =>
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 1,
        button: 0,
        ...centre(app.host, x, y),
      }),
    );
  const before = [...rows()];
  setTool("move");
  point("pointerdown", 1, 1);
  point("pointermove", 4, 1);
  expect(rows()[1]).toBe("....RR..");
  key("Escape");
  point("pointerup", 4, 1);
  expect(rows()).toEqual(before);
  expect([selection.x0, selection.x1]).toEqual([1, 2]);
  // A second drag of a block on the move goes back to the end of the first.
  await drag(app.host, [
    [1, 1],
    [2, 1],
  ]);
  point("pointerdown", 2, 1);
  point("pointermove", 5, 1);
  key("Escape");
  point("pointerup", 5, 1);
  expect(rows()[1]).toBe("..RR....");
  expect(selection.x0).toBe(2);
  undoEdit();
  expect(rows()).toEqual(before);
});

test("a block goes over the edge with the pointer, and comes back whole", async () => {
  setTool("move");
  await drag(app.host, [
    [1, 1],
    [-1, 1],
    [-3, 1],
    [2, 1],
  ]);
  expect(rows()[1]).toBe("..RR....");
});

test("⇧ adds a shape under Move, takes it out again, and adds a box under Select", async () => {
  const canvas = app.host.querySelector("[data-testid=canvas]")!;
  const press = (at: [number, number], to = at) => {
    const base = { bubbles: true, pointerId: 1, button: 0, shiftKey: true };
    for (const [type, cell] of [
      ["pointerdown", at],
      ["pointermove", to],
      ["pointerup", to],
    ] as const)
      canvas.dispatchEvent(new PointerEvent(type, { ...base, ...centre(app.host, ...cell) }));
  };
  await pick(1, 1);
  setTool("move");
  press([6, 4]);
  expect(selection.cells.size).toBe(5);
  press([2, 2]);
  expect([...selection.cells.keys()]).toEqual(["6,4"]);
  setTool("select");
  press([0, 0], [1, 0]);
  expect(selection.cells.size).toBe(3);
});

test("a click with Select, on a shape or on the selection, only lets go", async () => {
  await drag(app.host, [[1, 1]]);
  expect(hasSelection()).toBe(false);
  await pick(1, 1);
  await drag(app.host, [[1, 1]]);
  expect(hasSelection()).toBe(false);
});

test("a box may start and end off the grid, and takes what is on it", async () => {
  await drag(app.host, [
    [-3, -2],
    [1, 1],
  ]);
  expect([selection.x0, selection.y0, selection.x1, selection.y1]).toEqual([0, 0, 1, 1]);
  await drag(app.host, [
    [6, 4],
    [12, 9],
  ]);
  expect([selection.x0, selection.y0, selection.x1, selection.y1]).toEqual([6, 4, 7, 5]);
  await drag(app.host, [
    [-3, -2],
    [-1, 9],
  ]);
  expect(hasSelection()).toBe(false);
});

test("a box with Move takes every shape it touches, whole", async () => {
  setTool("move");
  await drag(app.host, [
    [0, 2],
    [1, 3],
  ]);
  expect(selection.cells.size).toBe(4);
  await drag(app.host, [
    [0, 0],
    [7, 5],
  ]);
  expect(selection.cells.size).toBe(5);
  await drag(app.host, [[4, 0]]);
  expect(hasSelection(), "a press on nothing lets go").toBe(false);
});

test("Move works on a slice as on the sprite", async () => {
  loadSprite({ ...sprite(), slices: [{ frames: sprite().frames }] }, "blocks.json");
  selectNode(slicePath(1));
  setTool("move");
  await sleep(60);
  await drag(app.host, [
    [1, 1],
    [2, 1],
  ]);
  expect(editor.sprite.slices![0].frames[0][1]).toBe("..RR....");
  expect(rows()[1]).toBe(".RR.....");
  await drag(app.host, [[5, 0]]);
  expect(editor.path, "a press on nothing stays on the slice").toEqual(slicePath(1));
});

test("a float stays on its own frame: stepping away and nudging cannot clobber the next", async () => {
  twoFrames();
  await pick(1, 1);
  nudgeSelection(1, 0); // lifts on frame 1
  editor.frame = 1;
  nudgeSelection(1, 0); // frame 2 is blank; nothing of frame 1 may land on it
  expect(editor.sprite.frames[1].every((r) => r === "........")).toBe(true);
  expect(editor.sprite.frames[0][1]).toBe("..RR....");
});

test("undo lets go of a lift, so the next nudge cannot redo it behind undo's back", async () => {
  await pick(1, 1);
  nudgeSelection(2, 0);
  undoEdit();
  expect(rows()[1]).toBe(".RR.....");
  nudgeSelection(0, 1);
  // A fresh lift of what is under the marquee now — empty cells — not the block.
  expect(rows()[1]).toBe(".RR.....");
});

test("⇧-arrows step a selection by ten, as they do a part", async () => {
  const wide = sprite();
  loadSprite({ ...wide, w: 16, frames: [wide.frames[0].map((r) => r + "........")] }, null);
  await sleep(60);
  setTool("select");
  await pick(1, 1);
  key("ArrowRight", { shiftKey: true });
  expect(selection.x0).toBe(11);
});

test("a click with Move inside a selection left by another frame picks the shape under it", async () => {
  twoFrames();
  await pick(1, 1); // the 2x2 block on frame 1
  editor.frame = 1;
  paint([[2, 2]], true); // frame 2: a lone pixel under the marquee frame 1 left
  await pick(2, 2);
  expect(selection.cells.size).toBe(1);
  expect([selection.x0, selection.y0]).toEqual([2, 2]);
});

test("a double-click takes every cell of the colour under it, connected or not", async () => {
  // A second red, away from the block: a shape click cannot reach it.
  editor.ink = "R";
  paint([[6, 1]], true);
  const canvas = app.host.querySelector("[data-testid=canvas]") as HTMLElement;
  setTool("move");
  await drag(app.host, [[1, 1]]);
  expect(selection.cells.size).toBe(4);
  canvas.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, ...centre(app.host, 1, 1) }));
  expect(selection.cells.size).toBe(5);
  expect(editor.tool).toBe("move");
  // Empty is not a colour: a double-click on nothing selects nothing.
  canvas.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, ...centre(app.host, 0, 0) }));
  expect(hasSelection()).toBe(false);
});
