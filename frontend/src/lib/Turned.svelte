<script lang="ts">
  // The sprite in depth, turned: over the stage while it turns from one side to another, and for as
  // long as it is looked at from between them. It lies where the flat canvas does and as large, so
  // square on the one goes over into the other. The slice in hand and the mirror are outlined; the
  // slice's outline is dragged to take another in hand, and with another in hand it is cut there. The
  // pane under it has every other press.
  import { depthOf, isAbout } from "dab-core";
  import { untrack } from "svelte";

  import {
    editor,
    halvesNow,
    inDepth,
    mirrorPath,
    perspective,
    sliceNow,
    stepSlice,
    turning,
  } from "./editor.svelte";
  import { endLook, hurry, isTurned, sectionNow, space, voxelsNow, wayNow } from "./space.svelte";
  import { viewport } from "./viewport.svelte";
  import { planeOf, renderVoxels, sheetOf, stepOf, WHOLE } from "./voxels";

  let canvas: HTMLCanvasElement | null = $state(null);

  // Another document, a mode over the flat canvas, or no slices left to turn.
  $effect(() => {
    void editor.opened;
    endLook();
    space.cut = false;
  });
  $effect(() => {
    if (space.view && (turning.on || perspective.on || !inDepth())) endLook();
  });

  // Another slice taken in hand while it is looked at, however that is done.
  let was: number | null = null;
  $effect(() => {
    const n = isTurned() ? sliceNow() : null;
    untrack(() => {
      if (was !== null && n !== null && n !== was) space.cut = true;
    });
    was = n;
  });

  const voxels = $derived(space.view ? voxelsNow() : null);
  const section = $derived(space.view ? sectionNow() : null);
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

  /** The least between two pictures of a sprite being drawn on, ms: one takes 20 to 60, and what is
   *  drawn shows on the stage over it at once. */
  const BETWEEN = 100;
  let shown: { voxels: typeof voxels; at: number } = { voxels: null, at: 0 };
  $effect(() => {
    const el = canvas;
    const [v, now, by, size, light] = [voxels, view, coarse, side, space.light];
    const cut = space.cut ? section : null;
    if (!el || !now || !v) return;
    const draw = () => {
      if (el.width !== size) el.width = el.height = size;
      const picture = renderVoxels(v, now, size, now.scale / by, WHOLE.at, cut, light);
      el.getContext("2d")?.putImageData(picture, 0, 0);
      shown = { voxels: v, at: performance.now() };
    };
    const wait = shown.at + BETWEEN - performance.now();
    if (!shown.voxels || shown.voxels === v || wait <= 0) return draw();
    const later = setTimeout(draw, wait);
    return () => clearTimeout(later);
  });

  const points = (corners: [number, number][]) =>
    corners.map((p) => p.map((c) => c * (view?.scale ?? 1))).join(" ");
  const slice = $derived(
    view && voxels && section ? points(planeOf(voxels, view, WHOLE.at, section)) : null,
  );
  const mirrors = $derived.by(() => {
    if (!view || !voxels || mirrorPath().length) return [];
    const size = { "left-right": voxels.w, "top-bottom": voxels.h, "front-back": voxels.d };
    const axes = Object.keys(size);
    return halvesNow().map((halves) =>
      points(sheetOf(voxels, view, WHOLE.at, axes.indexOf(halves), size[halves] / 2)),
    );
  });

  /** The least a slice is on the picture for its outline to follow the pointer, px; nearer to
   *  straight on, up and down move it, so many px a slice. */
  const LEAST = 2;
  const STRAIGHT = 8;
  /** The way the outline goes on the picture a slice further, px. */
  const step = $derived.by((): [number, number] => {
    if (!view) return [0, 0];
    const by = isAbout(editor.side) ? -view.scale : view.scale;
    const [x, y] = stepOf(view, wayNow()).map((c) => c * by);
    return Math.hypot(x, y) < LEAST ? [0, -STRAIGHT] : [x, y];
  });
  const CURSORS = ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"];
  const cursor = $derived(
    CURSORS[Math.round(Math.atan2(step[1], step[0]) / (Math.PI / 4) + 4) % 4],
  );

  let sliding = $state.raw<{ x: number; y: number; n: number; by: [number, number] } | null>(null);
  function slide(e: PointerEvent) {
    const n = sliceNow();
    if (e.button !== 0 || viewport.hand || n === null) return;
    e.stopPropagation();
    sliding = { x: e.clientX, y: e.clientY, n, by: step };
    space.moving = true;
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {
      /* a synthetic pointer: the drag still tracks, it just isn't captured */
    }
  }
  function slideOn(e: PointerEvent) {
    const now = sliceNow();
    if (!sliding || now === null) return;
    const { x, y, n, by } = sliding;
    const gone = (e.clientX - x) * by[0] + (e.clientY - y) * by[1];
    const to = Math.round(n + gone / (by[0] ** 2 + by[1] ** 2));
    stepSlice(Math.max(0, Math.min(depthOf(editor.sprite) - 1, to)) - now);
  }
  function slideEnd() {
    sliding = null;
    space.moving = false;
  }
</script>

<!-- Pressed on its way, it is there at once: what is drawn lands on what is seen. -->
<svelte:window onpointerdowncapture={hurry} />

{#if view}
  <div class="turned" class:leaving={space.leaving} data-testid="turned">
    <div class="middle" style:transform={`translate(${view.tx}px, ${view.ty}px)`}>
      <canvas
        bind:this={canvas}
        style:width={`${side * coarse}px`}
        style:height={`${side * coarse}px`}
      ></canvas>
      <svg aria-hidden="true">
        {#if slice}
          <polygon
            class="slice"
            class:cut={space.cut}
            class:sliding
            points={slice}
            data-testid="slice-plane"
          />
          {#if isTurned() && depthOf(editor.sprite) > 1}
            <!-- Wide enough to take hold of; < and > do the same from the keyboard. -->
            <polygon
              class="hold"
              role="presentation"
              points={slice}
              data-testid="slice-hold"
              style:cursor
              onpointerdown={slide}
              onpointermove={slideOn}
              onpointerup={slideEnd}
              onpointercancel={slideEnd}
            >
              <title>Drag to cut the sprite at another slice</title>
            </polygon>
          {/if}
        {/if}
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
  /* What is cut is drawn on, and keeps its own colours. */
  .slice.cut {
    fill: none;
  }
  .slice:has(+ .hold:hover),
  .slice.sliding {
    stroke-width: 2.5px;
  }
  .hold {
    pointer-events: stroke;
    stroke: transparent;
    stroke-width: 14px;
    touch-action: none;
  }
  .mirror {
    stroke: var(--halo-accent);
    stroke-dasharray: 6 5;
  }
</style>
