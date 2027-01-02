// A sprite in depth: the 3D panel, the sides it is drawn from, and its menu.
import { expect, onTestFinished, test } from "vitest";
import { page } from "vitest/browser";

import {
  editor,
  loadSprite,
  nudgeSelection,
  resetMarks,
  selectBox,
  selectNode,
  setThrough,
  setTool,
  sheet,
} from "../src/lib/editor.svelte";
import { EXAMPLE_SHEET, exampleCar } from "../src/lib/examples";
import { closeMenu } from "../src/lib/menu.svelte";
import { panels, toggleFold } from "../src/lib/panels.svelte";
import { endLook, hurry, lookAtWhole, space, turnBy, viewNow } from "../src/lib/space.svelte";
import { setBackdrop, setTheme } from "../src/lib/theme.svelte";
import { open, SPRITES } from "./rig";

const deep = () => {
  const car = SPRITES.car();
  return { ...car, slices: Array.from({ length: 7 }, () => ({ frames: car.frames })) };
};

test("the car from each side", async () => {
  if (panels.folded.voxels) toggleFold("voxels");
  const rig = await open(deep());
  onTestFinished(rig.stop);
  await rig.shot("60-depth-front");
  for (const [name, stack] of [
    ["Top", "down"],
    ["Right", "left"],
  ]) {
    await rig.click(`[aria-label="Sides"] [aria-label=${name}]`);
    expect(editor.sprite.stack).toBe(stack);
    hurry();
    await rig.shot(`60-depth-${name.toLowerCase()}`);
  }
  await page.viewport(1440, 800);
  await rig.shot("60-depth-wide");
  await page.viewport(1200, 800);
  // A resize closes a menu.
  await rig.settle();
  await rig.click('[aria-label="Actions for car"]');
  await rig.shot("61-depth-menu");
  const choose = (label: string) =>
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find((el) => el.textContent!.includes(label))!
      .click();
  choose("Layer direction");
  await rig.shot("61-depth-menu-direction");
  closeMenu();
  await rig.click('[aria-label="Actions for car"]');
  choose("Set this view as");
  await rig.shot("61-depth-menu-view");
  closeMenu();
});

test("the list of layers: one in hand, one carried to another place, from across, and the menus", async () => {
  const shut = panels.folded.slices;
  if (shut) toggleFold("slices");
  const car = deep();
  const slices = car.slices.map((s, i) => (i === 3 ? { ...s, name: "sidewall" } : s));
  const rig = await open({ ...car, front: "tread", slices });
  onTestFinished(() => {
    rig.stop();
    if (shut) toggleFold("slices");
  });
  selectNode(["#2"]);
  await rig.shot("64-layers");
  const row = (n: number) => document.querySelectorAll<HTMLElement>(".tree li.layer")[n];
  const { left, top, height } = row(5).getBoundingClientRect();
  const dataTransfer = new DataTransfer();
  const at = { bubbles: true, dataTransfer, clientX: left + 40, clientY: top + height * 0.8 };
  row(2).dispatchEvent(new DragEvent("dragstart", at));
  row(5).dispatchEvent(new DragEvent("dragover", at));
  await rig.shot("64-layers-carried");
  row(2).dispatchEvent(new DragEvent("dragend", at));
  await rig.click('[aria-label="Actions for layer 2"]');
  await rig.shot("64-layers-menu");
  closeMenu();
  const pane = document.querySelector('[data-testid="canvas"]')!.getBoundingClientRect();
  document.querySelector(".pane")!.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: pane.left + pane.width * 0.4,
      clientY: pane.top + pane.height * 0.3,
    }),
  );
  await rig.shot("64-layers-canvas-menu");
  const lines = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  lines.find((el) => el.textContent!.includes("Rows and columns"))!.click();
  await rig.shot("64-layers-rows");
  const point = (label: string) =>
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find((el) => el.textContent!.includes(label))!
      .dispatchEvent(new PointerEvent("pointerenter", { bubbles: true }));
  for (const label of ["Duplicate row", "Insert column left", "Remove column"]) {
    point(label);
    await rig.shot(`64-layers-${label.split(" ").join("-").toLowerCase()}`);
  }
  closeMenu();
  await rig.click('[aria-label="Sides"] [aria-label=Top]');
  hurry();
  await rig.shot("64-layers-across");
});

test("turned to look at, with a slice in hand and its flanks mirrored", async () => {
  const rig = await open(deep());
  onTestFinished(() => {
    endLook();
    rig.stop();
    localStorage.removeItem("sprite-editor:mirrors");
  });
  selectNode(["#3"]);
  editor.mirrors = { "": { on: true, over: ["front-back"] } };
  lookAtWhole();
  hurry();
  await rig.shot("61-depth-turned");
});

test("cut at a slice in 3D, and drawn on there", async () => {
  const rig = await open(deep());
  onTestFinished(() => {
    endLook();
    space.cut = false;
    setTool("pencil");
    rig.stop();
  });
  selectNode(["#3"]);
  lookAtWhole();
  hurry();
  await new Promise(requestAnimationFrame);
  await rig.click('[aria-label="Next layer"]');
  const over = document.querySelector('[data-testid="canvas"]')!.getBoundingClientRect();
  document.querySelector(".pane")!.dispatchEvent(
    new PointerEvent("pointermove", {
      bubbles: true,
      clientX: over.left + over.width * 0.45,
      clientY: over.top + over.height * 0.5,
    }),
  );
  await rig.shot("62-depth-cut");
  setTool("select");
  selectBox({ x: 4, y: 3 }, { x: 14, y: 9 });
  await rig.shot("62-depth-cut-selected");
});

test("dragged to near its right, which the axes mark", async () => {
  const rig = await open(deep());
  onTestFinished(() => {
    endLook();
    rig.stop();
  });
  turnBy(121, 9, viewNow(), true);
  await rig.shot("62-depth-catching");
});

test("close up on its roof, in 3D", async () => {
  if (panels.folded.voxels) toggleFold("voxels");
  const rig = await open(deep());
  onTestFinished(rig.stop);
  const art = document.querySelector('[data-testid="voxels-canvas"]') as HTMLCanvasElement;
  const box = art.getBoundingClientRect();
  const at = { clientX: box.left + box.width * 0.6, clientY: box.top + box.height * 0.45 };
  for (let i = 0; i < 3; i++)
    art.dispatchEvent(new WheelEvent("wheel", { ...at, deltaY: -50, ctrlKey: true }));
  await rig.shot("63-depth-close");
});

test("dark and light behind it, with a selection, in either theme", async () => {
  if (panels.folded.voxels) toggleFold("voxels");
  const rig = await open(deep());
  onTestFinished(() => {
    rig.stop();
    setTool("pencil");
    setBackdrop("auto");
    setTheme("auto");
  });
  setTool("select");
  for (const [theme, behind] of [
    ["light", "auto"],
    ["light", "dark"],
    ["dark", "auto"],
    ["dark", "light"],
  ] as const) {
    setTheme(theme);
    setBackdrop(behind);
    selectBox({ x: 1, y: 1 }, { x: 9, y: 8 });
    await rig.shot(`67-depth-${theme}-on-${behind}`);
  }
  setTheme("light");
  setBackdrop("auto");
  sheet.byName = { ...EXAMPLE_SHEET };
  loadSprite(exampleCar(), null);
  selectNode([editor.sprite.parts![0].name]);
  await rig.shot("67-parts-on-light");
});

test("cut across, the slice it is cut at in hand", async () => {
  if (panels.folded.voxels) toggleFold("voxels");
  const rig = await open(deep());
  onTestFinished(() => {
    endLook();
    space.cut = false;
    rig.stop();
  });
  await rig.shot("64-depth-whole");
  await rig.click('[aria-label="Cross-section"] [aria-label="Front"]');
  await rig.shot("64-depth-cut");
  await rig.click('[aria-label="Cross-section"] [aria-label="Side"]');
  hurry();
  await rig.shot("64-depth-cut-side");
  lookAtWhole();
  hurry();
  await rig.click('[aria-label="Cross-section"] [aria-label="Top"]');
  await rig.shot("64-depth-cut-both");
});

test("marks laid on the front, seen four slices deeper", async () => {
  const rig = await open(deep());
  onTestFinished(() => (resetMarks(), setTool("pencil"), rig.stop()));
  setTool("mark");
  await rig.drag([[14, 4]]);
  await rig.drag([
    [3, 7],
    [8, 2],
  ]);
  selectNode(["#4"]);
  setTool("pencil");
  await rig.shot("65-depth-marks");
});

test("a box round its tail, through every slice", async () => {
  const rig = await open(deep());
  onTestFinished(() => {
    endLook();
    space.cut = false;
    setThrough(false);
    setTool("pencil");
    rig.stop();
  });
  setTool("select");
  setThrough(true);
  selectNode(["#4"]);
  selectBox({ x: 2, y: 2 }, { x: 12, y: 12 });
  await rig.shot("66-depth-through");
  setTool("move");
  setThrough(false);
  await rig.shot("66-depth-move");
  setThrough(true);
  nudgeSelection(-2, 0);
  await rig.shot("66-depth-through-moved");
  await page.viewport(1440, 800);
  await rig.shot("66-depth-through-wide");
  await page.viewport(1200, 800);
  lookAtWhole();
  hurry();
  await rig.shot("66-depth-through-turned");
  setThrough(false);
  await rig.shot("66-depth-here-turned");
  setThrough(true);
  await rig.click('[aria-label="Cross-section"] [aria-label="Front"]');
  await rig.shot("66-depth-through-cut");
});

test("the help", async () => {
  const rig = await open(deep());
  onTestFinished(rig.stop);
  await rig.click('[aria-label="How dab works"]');
  await rig.shot("62-help");
});

test("mirrored: a car's flanks, and a face down its middle", async () => {
  if (panels.folded.voxels) toggleFold("voxels");
  const rig = await open(deep());
  onTestFinished(() => {
    rig.stop();
    editor.mirrors = {};
    setTool("pencil");
  });
  await rig.click('nav [aria-label="Mirror"]');
  selectNode(["#2"]);
  await rig.shot("68-mirror-flanks");
  setTool("select");
  selectNode([]);
  selectBox({ x: 1, y: 1 }, { x: 6, y: 5 });
  await rig.click('[aria-label="Mirrored halves"] button');
  await rig.shot("68-mirror-middle");
});

/** A seat three across, five high and two deep, and the car hollow for two of them. */
const seated = () => {
  const car = SPRITES.car();
  const hollow = car.frames[0].map((row, y) =>
    y < 1 || y > 7 ? row : row.replace(/[BG]/g, (ch, x) => (row[x - 1] === "." ? ch : ".")),
  );
  const seat = { w: 3, h: 5, palette: { L: "#b08050", D: "#805830" } };
  sheet.byName = {
    ...EXAMPLE_SHEET,
    seat: {
      ...{ name: "seat", ...seat, frames: [["L..", "L..", "L..", "LLL", "DDD"]] },
      slices: [{ frames: [["D..", "D..", "D..", "DDD", "DDD"]] }],
    },
  };
  return {
    ...car,
    slices: Array.from({ length: 7 }, (_, i) => ({ frames: i < 6 ? [hollow] : car.frames })),
    parts: [
      { name: "seat_l", x: 7, y: 2, z: 5, use: "seat" },
      { name: "seat_r", x: 7, y: 2, z: 1, use: "seat" },
    ],
  };
};

test("seats in a car, on a slice, in hand, from above and turned", async () => {
  if (panels.folded.voxels) toggleFold("voxels");
  const rig = await open(seated());
  onTestFinished(() => {
    endLook();
    setTool("pencil");
    sheet.byName = { ...EXAMPLE_SHEET };
    rig.stop();
  });
  selectNode(["#2"]);
  await rig.shot("69-seats-slice");
  setTool("move");
  selectNode(["seat_r"]);
  await rig.shot("69-seats-in-hand");
  await rig.click('[aria-label="Sides"] [aria-label=Top]');
  expect(editor.path).toEqual(["seat_r"]);
  hurry();
  await rig.shot("69-seats-top");
  lookAtWhole();
  hurry();
  await rig.shot("69-seats-turned");
  space.cut = true;
  hurry();
  await rig.shot("69-seats-cut");
  await rig.click('[aria-label="Previous section"]');
  await rig.shot("69-seats-cut-before");
  space.cut = false;
});
