// The drawing tools as they are set: a wide brush, filled shapes, what ⇧ does before a press, a tool's
// own menu and the settings.
import { expect, onTestFinished, test } from "vitest";

import { editor } from "../src/lib/editor.svelte";
import { open, SPRITES } from "./rig";

test("a wide brush, the line ⇧ would draw, and a filled shape on its way", async () => {
  const rig = await open(SPRITES.car());
  onTestFinished(rig.stop);
  const canvas = rig.host.querySelector("[data-testid=canvas]")!;
  const send = (type: string, x: number, y: number, shiftKey = false) =>
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 1,
        buttons: 1,
        shiftKey,
        ...rig.cell(x, y),
      }),
    );
  editor.ink = "R";
  editor.tool = "pencil";
  editor.brush.pencil = 3;
  send("pointermove", 6, 6);
  await rig.settle();
  await rig.shot("tools-brush");

  editor.brush.pencil = 1;
  send("pointerdown", 2, 2);
  send("pointerup", 2, 2);
  send("pointermove", 12, 7, true);
  await rig.settle();
  await rig.shot("tools-straight");

  editor.tool = "ellipse";
  editor.other = { ellipse: true, fill: true, rect: true };
  send("pointerdown", 4, 1, true);
  send("pointermove", 12, 4, true);
  await rig.settle();
  await rig.shot("tools-circle");
  send("pointerup", 12, 4, true);
  editor.tool = "fill";
  send("pointermove", 1, 1);
  await rig.settle();
  await rig.shot("tools-everywhere");

  const pencil = rig.host.querySelector<HTMLElement>('.rail [aria-label="Pencil"]')!;
  const at = pencil.getBoundingClientRect();
  pencil.dispatchEvent(
    new MouseEvent("contextmenu", { bubbles: true, clientX: at.left, clientY: at.top }),
  );
  await rig.settle();
  expect(document.querySelectorAll('[role="menuitem"]').length).toBeGreaterThan(4);
  await rig.shot("tools-menu");
});

test("the help", async () => {
  const rig = await open(SPRITES.car());
  onTestFinished(rig.stop);
  rig.host.querySelector<HTMLElement>('[aria-label="How dab works"], [aria-label="Help"]')!.click();
  await rig.settle();
  document.querySelector("kbd")!.scrollIntoView();
  await rig.settle();
  await rig.shot("tools-help");
});

test("the settings", async () => {
  const rig = await open(SPRITES.car());
  onTestFinished(rig.stop);
  rig.host.querySelector<HTMLElement>('[aria-label="Settings"]')!.click();
  await rig.settle();
  await rig.shot("tools-settings");
});
