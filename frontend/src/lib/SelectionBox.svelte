<script lang="ts">
  // What is selected, on a sprite seen turned: how far it reaches, dashed as on the flat canvas. One
  // slice thick, or through all of them, so which of the two it takes is seen before it is moved.
  import { depthOf, sliceOf } from "dab-core";

  import {
    editor,
    gridsNow,
    hasSelection,
    pasteFloating,
    pathKey,
    selection,
    sliceNow,
  } from "./editor.svelte";
  import { SQUARE } from "./space.svelte";
  import { edgesOf, type Look, type Orbit, WHOLE } from "./voxels";

  type Props = { orbit: Orbit; at?: Look["at"]; scale: number };
  let { orbit, at = WHOLE.at, scale }: Props = $props();

  const edges = $derived.by(() => {
    if (!hasSelection() || sliceNow() === null || editor.playing) return null;
    const on = gridsNow()
      .filter(({ path }) => !editor.hidden[pathKey(path)])
      .map(({ path }) => (path.length ? (sliceOf(path) ?? 0) : 0));
    if (!on.length) return null;
    const { w, h } = editor.sprite;
    const size = { w, h, d: depthOf(editor.sprite) };
    return edgesOf(size, orbit, at, SQUARE[editor.side], {
      x: [selection.x0, selection.x1 + 1],
      y: [selection.y0, selection.y1 + 1],
      slices: [Math.min(...on), Math.max(...on) + 1],
    });
  });
  const lines = (list: [number, number][][]) =>
    list.map((edge) => `M${edge.map((p) => p.map((c) => c * scale).join(" ")).join("L")}`).join("");
</script>

{#if edges}
  {@const before = lines(edges.before)}
  <g class:floating={pasteFloating()} data-testid="selection-box">
    <path class="behind" d={lines(edges.behind)} />
    <path class="under" d={before} />
    <path class="ants" d={before} />
  </g>
{/if}

<style>
  g {
    --ant: #fff;
  }
  /* As the marching outline is on the canvas: accent, on what is not yet put down. */
  .floating {
    --ant: var(--halo-accent);
  }
  path {
    fill: none;
    stroke-width: 1.25px;
  }
  .under {
    stroke: rgb(0 0 0 / 0.75);
    stroke-width: 2px;
  }
  .ants,
  .behind {
    stroke: var(--ant);
    stroke-dasharray: 3 3;
  }
  .behind {
    opacity: 0.4;
  }
  .ants {
    animation: crawl 0.5s linear infinite;
  }
  @keyframes crawl {
    to {
      stroke-dashoffset: -6px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .ants {
      animation: none;
    }
  }
</style>
