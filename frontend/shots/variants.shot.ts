// A variant in the palette panel: its colours on the swatches, the palette's own at their edge.
import type { SpriteFile } from "dab-core";
import { expect, onTestFinished, test } from "vitest";

import { editor, selectNode } from "../src/lib/editor.svelte";
import { endPeek, startPeek } from "../src/lib/peek.svelte";
import { open, SPRITES } from "./rig";

const rusted = (): SpriteFile => {
  const car = SPRITES.car();
  return {
    ...car,
    // Glass is see-through as it is, and not once rusted over; the wheels the other way round.
    palette: { ...car.palette, G: "#a0d8f080" },
    variants: { rusted: { B: "#8f4f2c", G: "#5b4a3c", T: "#22222860" } },
    parts: [
      { name: "door", x: 6, y: 4, w: 2, h: 2, palette: { D: "#3060c0" }, frames: [["DD", "DD"]] },
    ],
  };
};

test("a variant in the palette: at rest and held, light and dark", async () => {
  const rig = await open(rusted());
  onTestFinished(() => {
    endPeek();
    delete document.documentElement.dataset.theme;
    rig.stop();
  });
  editor.variant = "rusted";
  editor.ink = "G";
  await rig.settle(300);
  expect(document.querySelectorAll(".grid .base").length).toBe(3);
  await rig.shot("variant-rest");
  startPeek();
  await rig.settle(300);
  await rig.shot("variant-peek");
  document.documentElement.dataset.theme = "dark";
  await rig.settle(300);
  await rig.shot("variant-peek-dark");
  endPeek();
  await rig.settle(300);
  await rig.shot("variant-rest-dark");

  selectNode(["door"]);
  editor.ink = "D";
  await rig.settle(300);
  expect(document.querySelectorAll(".grid .base").length).toBe(0);
  await rig.shot("variant-part");
});
