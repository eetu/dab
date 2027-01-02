<script lang="ts">
  // The marks over the art: only outlines, so a cell under one still shows its colour. SVG rather
  // than the canvas, whose finest line is a whole cell.
  import { editor, marks, marksHere } from "./editor.svelte";

  type Cell = { x: number; y: number };
  type Props = {
    /** The stage's box, in the sprite's coordinates. */
    box: { x: number; y: number; w: number; h: number };
    /** What the tool would lay now. */
    next: { cells: Cell[]; cross: boolean } | null;
  };
  let { box, next }: Props = $props();

  /** The edge of a set of cells, each side of a cell with no other of them past it. */
  function edge(cells: Cell[]): string {
    const has = new Set(cells.map((c) => `${c.x},${c.y}`));
    let d = "";
    for (const { x, y } of cells) {
      if (!has.has(`${x},${y - 1}`)) d += `M${x} ${y}h1`;
      if (!has.has(`${x},${y + 1}`)) d += `M${x} ${y + 1}h1`;
      if (!has.has(`${x - 1},${y}`)) d += `M${x} ${y}v1`;
      if (!has.has(`${x + 1},${y}`)) d += `M${x + 1} ${y}v1`;
    }
    return d;
  }
  /** Either side of a cell's column and its row, across the whole stage. */
  const across = ({ x, y }: Cell) =>
    `M${x} ${box.y}v${box.h}M${x + 1} ${box.y}v${box.h}` +
    `M${box.x} ${y}h${box.w}M${box.x} ${y + 1}h${box.w}`;

  const laid = $derived(marks.shown && !editor.playing ? marksHere() : []);
</script>

{#snippet drawn(cells: Cell[], cross: boolean)}
  {#if cross}
    {const d = $derived(across(cells[0]))}
    <path class="halo faint" {d} />
    <path class="faint" {d} />
  {/if}
  {const d = $derived(edge(cells))}
  <path class="halo" {d} />
  <path {d} />
{/snippet}

<svg class="marks" viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} preserveAspectRatio="none">
  {#each laid as m, i (i)}
    <g data-testid="mark">{@render drawn(m.cells, m.cross)}</g>
  {/each}
  {#if next}
    <g class="next">{@render drawn(next.cells, next.cross)}</g>
  {/if}
</svg>

<style>
  .marks {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  path {
    fill: none;
    stroke: rgb(150, 205, 255);
    stroke-width: 1px;
    vector-effect: non-scaling-stroke;
  }
  /* Under each line a dark one, so it shows on light art and on blue. */
  .halo {
    stroke: rgba(0, 0, 0, 0.6);
    stroke-width: 3px;
  }
  .faint {
    opacity: 0.55;
  }
  .next {
    opacity: 0.6;
  }
</style>
