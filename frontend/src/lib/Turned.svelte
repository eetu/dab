<script lang="ts">
  // The sprite in depth, turned: over the stage while it turns from one side to another, and for as
  // long as it is looked at from between them. It lies where the flat canvas does and as large, so
  // square on the one goes over into the other. The slice in hand and the mirror are outlined.
  import { sliceFrom } from "dab-core";

  import {
    editor,
    halvesNow,
    inDepth,
    mirrorPath,
    perspective,
    sliceNow,
    turning,
  } from "./editor.svelte";
  import { twoFingers, zoomAndPan } from "./gestures";
  import {
    endLook,
    hurry,
    isTurned,
    letGo,
    panLook,
    space,
    turnBy,
    type View,
    viewNow,
    voxelsNow,
    wayNow,
    zoomLook,
  } from "./space.svelte";
  import { viewport } from "./viewport.svelte";
  import { planeOf, renderVoxels, sheetOf, WHOLE } from "./voxels";

  let canvas: HTMLCanvasElement | null = $state(null);
  let drag: { x: number; y: number; from: View } | null = $state.raw(null);
  let panning = $state(false);

  // Another document, a mode over the flat canvas, or no slices left to turn.
  $effect(() => {
    void editor.opened;
    endLook();
  });
  $effect(() => {
    if (space.view && (turning.on || perspective.on || !inDepth())) endLook();
  });

  const voxels = $derived(space.view ? voxelsNow() : null);
  const view = $derived(space.view);
  /** Screen pixels to one of the picture's: coarser on the move, so it keeps up. */
  const coarse = $derived(view && space.moving && view.scale >= 2 ? 2 : 1);
  /** The picture's side, no more than what shows of it. */
  const side = $derived.by(() => {
    if (!view || !voxels) return 1;
    const all = Math.hypot(voxels.w, voxels.h, voxels.d) * view.scale + 2;
    const seen = Math.max(
      viewport.paneW + 2 * Math.abs(view.tx),
      viewport.paneH + 2 * Math.abs(view.ty),
    );
    return Math.max(1, Math.ceil(Math.min(all, seen) / coarse / 2) * 2);
  });

  $effect(() => {
    const el = canvas;
    if (!el || !view || !voxels) return;
    if (el.width !== side) el.width = el.height = side;
    const picture = renderVoxels(
      voxels,
      view,
      side,
      view.scale / coarse,
      WHOLE.at,
      null,
      space.light,
    );
    el.getContext("2d")?.putImageData(picture, 0, 0);
  });

  const points = (corners: [number, number][]) =>
    corners.map((p) => p.map((c) => c * (view?.scale ?? 1))).join(" ");
  const slice = $derived.by(() => {
    const n = sliceNow();
    if (!view || !voxels || n === null) return null;
    const at = sliceFrom(editor.sprite, editor.side, n);
    return points(planeOf(voxels, view, WHOLE.at, { face: wayNow(), at }));
  });
  const mirrors = $derived.by(() => {
    if (!view || !voxels || mirrorPath().length) return [];
    const size = { "left-right": voxels.w, "top-bottom": voxels.h, "front-back": voxels.d };
    const axes = Object.keys(size);
    return halvesNow().map((halves) =>
      points(sheetOf(voxels, view, WHOLE.at, axes.indexOf(halves), size[halves] / 2)),
    );
  });

  function zoomAt(factor: number, p: { clientX: number; clientY: number }) {
    const box = canvas?.closest(".pane")?.getBoundingClientRect();
    if (box) {
      zoomLook(factor, p.clientX - box.left - box.width / 2, p.clientY - box.top - box.height / 2);
    }
  }
  const pan = (dx: number, dy: number) => (panLook(dx, dy), true);
  const fingers = twoFingers(zoomAt, pan);
  /** Kept from the pane under it, which zooms the flat canvas by the same gestures. */
  const gestures = Object.fromEntries(
    Object.entries(zoomAndPan(zoomAt, pan)).map(([on, take]) => [
      on,
      (e: Event) => (e.stopPropagation(), (take as (e: Event) => void)(e)),
    ]),
  );

  function down(e: PointerEvent) {
    e.stopPropagation();
    if (fingers.down(e)) {
      drag = null;
      space.moving = false;
      return;
    }
    panning = viewport.hand || e.button === 1;
    if (!panning && (e.button !== 0 || !space.view)) return;
    if (!panning) drag = { x: e.clientX, y: e.clientY, from: viewNow() };
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {
      /* a synthetic pointer: the drag still tracks, it just isn't captured */
    }
  }
  function move(e: PointerEvent) {
    if (fingers.move(e)) return;
    if (panning) panLook(e.movementX, e.movementY);
    if (drag) turnBy(e.clientX - drag.x, e.clientY - drag.y, drag.from);
  }
  function up(e: PointerEvent) {
    fingers.up(e);
    panning = false;
    if (!drag) return;
    drag = null;
    letGo();
  }
</script>

<!-- Pressed on its way, it is there at once: what is drawn lands on what is seen. -->
<svelte:window onpointerdowncapture={hurry} />

{#if view}
  <div
    class="turned"
    class:look={isTurned()}
    class:leaving={space.leaving}
    class:hand={panning || viewport.hand}
    data-testid="turned"
    role="presentation"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    ondblclick={(e) => e.stopPropagation()}
    {...gestures}
  >
    <div class="middle" style:transform={`translate(${view.tx}px, ${view.ty}px)`}>
      <canvas
        bind:this={canvas}
        style:width={`${side * coarse}px`}
        style:height={`${side * coarse}px`}
      ></canvas>
      <svg aria-hidden="true">
        {#if slice}<polygon class="slice" points={slice} data-testid="slice-plane" />{/if}
        {#each mirrors as m, i (i)}
          <polygon class="mirror" points={m} data-testid="mirror-plane" />
        {/each}
      </svg>
    </div>
  </div>
{/if}

<style>
  .turned {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    background: var(--around);
  }
  .turned.look {
    pointer-events: auto;
    cursor: move;
    touch-action: none;
  }
  .turned.hand {
    cursor: grab;
  }
  .leaving {
    opacity: 0;
    transition: opacity 120ms;
  }
  .middle {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 0;
    height: 0;
  }
  canvas {
    position: absolute;
    transform: translate(-50%, -50%);
    image-rendering: pixelated;
    /* Its size is the picture's: no rule for media elsewhere may shrink it. */
    max-width: none;
  }
  svg {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: visible;
  }
  polygon {
    fill: none;
    stroke-width: 1.5px;
    stroke-linejoin: round;
  }
  .slice {
    fill: rgb(var(--aid) / 0.08);
    stroke: rgb(var(--aid) / 0.9);
  }
  .mirror {
    stroke: var(--halo-accent);
    stroke-dasharray: 6 5;
  }
</style>
