<script lang="ts">
  // What is selected, on a sprite seen turned: how far it reaches, dashed as on the flat canvas. One
  // slice thick, or through all of them, so which of the two it takes is seen before it is moved. And
  // a part in hand, whole.
  import { sliceOf } from "dab-core";

  import {
    editor,
    gridsNow,
    hasSelection,
    isHidden,
    partBox,
    pasteFloating,
    selection,
    sliceNow,
    stageBox,
  } from "./editor.svelte";
  import { reachNow, SQUARE } from "./space.svelte";
  import { type Block, edgesOf, type Look, type Orbit, WHOLE } from "./voxels";

  type Props = { orbit: Orbit; at?: Look["at"]; scale: number };
  let { orbit, at = WHOLE.at, scale }: Props = $props();

  /** In the sprite's own cells and slices. */
  const block = $derived.by((): Block | null => {
    if (editor.playing) return null;
    const part = partBox(editor.path);
    if (part) {
      const { x, y, z, w, h, deep } = part;
      return { x: [x, x + w], y: [y, y + h], slices: [z, z + deep] };
    }
    if (!hasSelection() || sliceNow() === null) return null;
    const on = gridsNow()
      .filter(({ path }) => !isHidden(path))
      .map(({ path }) => sliceOf(path) ?? 0);
    if (!on.length) return null;
    return {
      x: [selection.x0, selection.x1 + 1],
      y: [selection.y0, selection.y1 + 1],
      slices: [Math.min(...on), Math.max(...on) + 1],
    };
  });
  const isPart = $derived(!!partBox(editor.path));

  const edges = $derived.by(() => {
    if (!block) return null;
    const { x, y, w, h } = stageBox();
    const { deep, before } = reachNow();
    const by = ([from, to]: [number, number], off: number): [number, number] => [
      from + off,
      to + off,
    ];
    return edgesOf({ w, h, d: deep }, orbit, at, SQUARE[editor.side], {
      x: by(block.x, -x),
      y: by(block.y, -y),
      slices: by(block.slices, before),
    });
  });
  const lines = (list: [number, number][][]) =>
    list.map((edge) => `M${edge.map((p) => p.map((c) => c * scale).join(" ")).join("L")}`).join("");
</script>

{#if edges}
  {const before = $derived(lines(edges.before))}
  <g class={{ floating: pasteFloating(), part: isPart }} data-testid="selection-box">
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
  /* A part in hand, outlined as on the flat canvas. */
  .part {
    --ant: rgb(var(--aid));
  }
  .part .ants {
    animation: none;
    stroke-dasharray: none;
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
