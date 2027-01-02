// What is in hand: the two colours, and what Fill would colour before it does.
import { expect, onTestFinished, test } from "vitest";

import { editor } from "../src/lib/editor.svelte";
import { open, SPRITES } from "./rig";

test("the two colours in hand, and the second one drawing", async () => {
  const rig = await open(SPRITES.car());
  onTestFinished(rig.stop);
  editor.ink = "R";
  editor.ink2 = "G";
  editor.tool = "pencil";
  const canvas = rig.host.querySelector("[data-testid=canvas]")!;
  const over = (x: number, y: number, metaKey = false) =>
    canvas.dispatchEvent(
      new PointerEvent("pointermove", { bubbles: true, metaKey, ...rig.cell(x, y) }),
    );
  over(6, 6);
  await rig.settle();
  expect(editor.second).toBe(false);
  await rig.shot("hands-first");
  over(6, 6, true);
  await rig.settle();
  expect(editor.second).toBe(true);
  await rig.shot("hands-second");
  over(6, 6);
  editor.tool = "fill";
  over(6, 3);
  await rig.settle();
  await rig.shot("hands-fill");
  over(1, 1);
  await rig.settle();
  await rig.shot("hands-fill-around");
});
