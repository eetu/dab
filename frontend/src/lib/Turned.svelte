<script lang="ts">
  // The sprite in depth, turned: over the stage while it turns from one side to another, and for as
  // long as it is looked at from between them. It lies where the flat canvas does and as large, so
  // square on the one goes over into the other. The slice looked at, the part in hand and the mirror are
  // outlined; the slice's outline is dragged to go to another, and gone to another it is cut there. A
  // part in hand stays in hand and in place. The pane under it has every other press.
  import { levelOf } from "dab-core";
  import { untrack } from "svelte";

  import CutLine from "./CutLine.svelte";
  import {
    editor,
    goesThrough,
    halvesNow,
    inDepth,
    mirrorPath,
    partAt,
    pathKey,
    perspective,
    stageSlice,
    turning,
  } from "./editor.svelte";
  import { panels } from "./panels.svelte";
  import SelectionBox from "./SelectionBox.svelte";
  import {
    endLook,
    hurry,
    isTurned,
    layNow,
    ownBox,
    partNow,
    sectionNow,
    space,
    voxelsNow,
  } from "./space.svelte";
  import { viewport } from "./viewport.svelte";
  import { renderVoxels, sheetOf, throughTo, WHOLE } from "./voxels";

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

  // Another slice gone to while it is looked at, however that is done: not by taking a part in hand,
  // nor by what puts that part elsewhere.
  let was: { part: string; n: number } | null = null;
  $effect(() => {
    const { path, looked } = editor;
    const part = partAt(path) ? pathKey(path) : "";
    const now = isTurned() && levelOf(path) === null ? { part, n: stageSlice() } : null;
    untrack(() => {
      const gone = was && now && was.part === part && was.n !== now.n;
      if (gone && (!part || looked)) space.cut = true;
    });
    was = now;
  });

  const voxels = $derived(space.view ? voxelsNow() : null);
  const section = $derived(space.view ? sectionNow() : null);
  const view = $derived(space.view);
  /** The picture's side, no more than what shows of it. */
  const side = $derived.by(() => {
    if (!view || !voxels) return 1;
    const all = Math.hypot(voxels.w, voxels.h, voxels.d) * view.scale + 2;
    const seen = Math.max(
      viewport.paneW + 2 * Math.abs(view.tx),
      viewport.paneH + 2 * Math.abs(view.ty),
    );
    return Math.max(1, Math.ceil(Math.min(all, seen) / 2) * 2);
  });

  $effect(() => {
    if (!canvas || !view || !voxels) return;
    if (canvas.width !== side) canvas.width = canvas.height = side;
    const cut = space.cut ? section : null;
    const seen = (v: typeof voxels) =>
      renderVoxels(v, view, side, view.scale, WHOLE.at, cut, space.light);
    const part = partNow();
    const picture = part ? throughTo(seen(voxels), seen(part), panels.clear) : seen(voxels);
    canvas.getContext("2d")?.putImageData(picture, 0, 0);
  });

  const points = (corners: [number, number][]) =>
    corners.map((p) => p.map((c) => c * (view?.scale ?? 1))).join(" ");
  const mirrors = $derived.by(() => {
    if (!view || !voxels || mirrorPath().length) return [];
    const { x, y, z, w, h, d } = ownBox();
    const middle = { "left-right": x + w / 2, "top-bottom": y + h / 2, "front-back": z + d / 2 };
    const axes = Object.keys(middle);
    return halvesNow().map((halves) =>
      points(sheetOf(voxels, view, WHOLE.at, axes.indexOf(halves), middle[halves])),
    );
  });
</script>

<!-- Pressed on its way, it is there at once: what is drawn lands on what is seen. -->
<svelte:window onpointerdowncapture={hurry} />

{#if view}
  <div class={["turned", { leaving: space.leaving }]} data-testid="turned">
    <div class="middle" style:transform={`translate(${view.tx}px, ${view.ty}px)`}>
      <canvas bind:this={canvas} style:width={`${side}px`} style:height={`${side}px`}></canvas>
      <svg aria-hidden="true">
        <CutLine orbit={view} scale={view.scale} still={!isTurned()} />
        {#each mirrors as m, i (i)}
          <polygon class="mirror" points={m} data-testid="mirror-plane" />
        {/each}
        <!-- On a cut the canvas itself shows what is selected of it, but a part reaches past it. -->
        {#if goesThrough() || !layNow() || partAt(editor.path)}
          <SelectionBox orbit={view} scale={view.scale} />
        {/if}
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
  .mirror {
    stroke: var(--halo-accent);
    stroke-dasharray: 6 5;
  }
</style>
