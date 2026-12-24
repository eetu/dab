// A sprite in depth: the 3D panel, the sides it is drawn from, and its menu.
import { expect, onTestFinished, test } from "vitest";
import { page } from "vitest/browser";

import { editor, resetMarks, selectNode, setTool } from "../src/lib/editor.svelte";
import { panels, toggleFold } from "../src/lib/panels.svelte";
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
    ["Side", "left"],
  ]) {
    await rig.click(`[aria-label="Draw it from"] [aria-label=${name}]`);
    expect(editor.sprite.stack).toBe(stack);
    await rig.shot(`60-depth-${name.toLowerCase()}`);
  }
  await page.viewport(1440, 800);
  await rig.shot("60-depth-wide");
  await page.viewport(1200, 800);
  await rig.click('[aria-label="Actions for car"]');
  await rig.shot("61-depth-menu");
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

test("cut across, the slice it is cut at in hand", async () => {
  if (panels.folded.voxels) toggleFold("voxels");
  const rig = await open(deep());
  onTestFinished(rig.stop);
  await rig.click('[aria-label="Cut it across"] [aria-label="Front"]');
  await rig.shot("64-depth-cut");
  await rig.click('[aria-label="Cut it across"] [aria-label="Side"]');
  await rig.shot("64-depth-cut-side");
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

test("the help", async () => {
  const rig = await open(deep());
  onTestFinished(rig.stop);
  await rig.click('[aria-label="How dab works"]');
  await rig.shot("62-help");
});
