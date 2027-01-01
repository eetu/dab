<script lang="ts">
  // What there is to set on a sprite in depth: the slice in hand, or those the part in hand takes,
  // counted from the side it is drawn from, what shows beside it, and whether a selection takes every
  // slice; and on any sprite its marks, and which halves are mirrored. In words, and in a row of its own
  // above the canvas rather than over it: it is there all the time, and would hide the cells under it.
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Crosshair from "@lucide/svelte/icons/crosshair";
  import Layers from "@lucide/svelte/icons/layers";
  import Scissors from "@lucide/svelte/icons/scissors-line-dashed";
  import Mirror from "@lucide/svelte/icons/triangles-centerline-dashed-horizontal";
  import { depthOf, type Halves, halvesOf } from "dab-core";

  import {
    editor,
    goesThrough,
    halvesNow,
    inDepth,
    marks,
    mirrorNode,
    noNeighbours,
    noThrough,
    partBox,
    perspective,
    pickUnlike,
    sliceNow,
    slicesBeside,
    stepSlice,
    toggleHalves,
    toggleThrough,
    turning,
    unlikeNow,
  } from "./editor.svelte";
  import IconButton from "./IconButton.svelte";
  import { openMirror } from "./mirror.svelte";
  import { isTurned, space } from "./space.svelte";
  import ThroughIcon from "./ThroughIcon.svelte";

  const n = $derived(sliceNow());
  const last = $derived(depthOf(editor.sprite) - 1);
  const name = $derived(n ? editor.sprite.slices?.[n - 1]?.name : undefined);
  /** Numbered as the tree does it: the front is no slice of its own there. */
  const numbered = (i: number) => (i > 0 ? `#${i}` : String(i));
  const part = $derived(partBox(editor.path));
  const at = $derived.by(() => {
    if (!part) return n === null ? "–" : numbered(n);
    return numbered(part.z) + (part.deep > 1 ? `–${part.z + part.deep - 1}` : "");
  });

  const HALVES: Record<Halves, string> = {
    "left-right": "Left and right",
    "top-bottom": "Top and bottom",
    "front-back": "Front and back",
  };
  const mirrored = $derived(halvesNow());
  const beside = $derived(slicesBeside().map((i) => (i ? `#${i}` : "0")));
  const apart = $derived(mirrored.reduce((sum, halves) => sum + unlikeNow(halves).length, 0));
</script>

{#if inDepth() || marks.list.length || mirrored.length}
  <!-- Inert while a turn or the perspective brush has the canvas: what is on it is a preview. -->
  <div class="depth" role="group" aria-label="Depth" inert={turning.on || perspective.on}>
    {#if inDepth()}
      {#if last}
        <div class="step" role="group" aria-label="Slice">
          <IconButton
            size="sm"
            ghost
            label={part ? "Nearer" : "Previous slice"}
            hint={part ? "Nearer (<)" : "Previous slice (<)"}
            disabled={!n && !part}
            onclick={() => stepSlice(-1)}
          >
            <ChevronLeft size={14} />
          </IconButton>
          <output
            title={`${part ? `Slices that ${editor.path.at(-1)} takes` : "Slice you draw on"}, counted from the ${editor.side}` +
              (beside.length ? `. Mirrored on ${beside.join(" and ")}` : "")}
          >
            {at}{#each beside as b (b)}<span class="beside">+ {b}</span>{/each} / {last}{#if name}<span
                class="name"
              >
                {name}
              </span>{/if}
          </output>
          <IconButton
            size="sm"
            ghost
            label={part ? "Deeper" : "Next slice"}
            hint={part ? "Deeper (>)" : "Next slice (>)"}
            disabled={!part && (n === null || n === last)}
            onclick={() => stepSlice(1)}
          >
            <ChevronRight size={14} />
          </IconButton>
        </div>
        {#if isTurned()}
          <button
            class:on={space.cut}
            aria-pressed={space.cut}
            disabled={n === null && !part}
            data-testid="depth-cut"
            title="Hide everything in front of this slice, and draw on the cut"
            onclick={() => (space.cut = !space.cut)}
          >
            <Scissors size={13} /> Cut at this slice
          </button>
        {:else}
          <button
            class:on={editor.neighbours && !noNeighbours()}
            aria-pressed={editor.neighbours && !noNeighbours()}
            disabled={!!noNeighbours()}
            title={noNeighbours() ?? "Show the slice before in blue, the slice after in green (⇧N)"}
            onclick={() => (editor.neighbours = !editor.neighbours)}
          >
            <Layers size={13} /> Slices either side
          </button>
        {/if}
        <button
          class:on={goesThrough()}
          aria-pressed={goesThrough()}
          disabled={!!noThrough()}
          title={noThrough() ?? "Select and move pixels on every slice, not on this one alone (⇧M)"}
          onclick={toggleThrough}
        >
          <ThroughIcon size={13} /> Select through
        </button>
      {/if}
    {/if}
    {#if marks.list.length}
      <button
        class:on={marks.shown}
        aria-pressed={marks.shown}
        title="Show or hide the marks (⇧K)"
        onclick={() => (marks.shown = !marks.shown)}
      >
        <Crosshair size={13} /> Marks
      </button>
    {/if}
    {#if mirrored.length}
      <div class="mirror" role="group" aria-label="Mirrored halves">
        <span class="icon" title="Mirror (X)"><Mirror size={13} /></span>
        {#each halvesOf(mirrorNode()) as halves (halves)}
          <button
            class:on={mirrored.includes(halves)}
            aria-pressed={mirrored.includes(halves)}
            title={`Mirror between ${HALVES[halves].toLowerCase()}`}
            onclick={() => toggleHalves(halves)}
          >
            {HALVES[halves]}
          </button>
        {/each}
        {#if apart}
          <button
            title="Select the cells that differ. Click again for the next slice"
            onclick={pickUnlike}
          >
            {apart === 1 ? "1 cell differs" : `${apart} cells differ`}
          </button>
          <button title="Copy one half over the other" onclick={openMirror}>Mirror…</button>
        {:else}
          <span class="name">alike</span>
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .depth {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem 0.6rem;
    padding: 0.3rem 0.6rem;
    border-bottom: 1px solid var(--halo-border);
    background: var(--halo-bg-light);
    font-size: 0.72rem;
  }
  .depth[inert] {
    opacity: 0.45;
  }
  .step {
    display: flex;
    align-items: center;
    gap: 0.15rem;
  }
  output {
    display: flex;
    gap: 0.3rem;
    justify-content: center;
    /* Room for #99 / 99, so the arrows stay under the pointer as it counts. */
    min-width: 3.8rem;
    color: var(--halo-text-main);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .name {
    color: var(--halo-text-light);
  }
  .mirror {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }
  .icon {
    display: flex;
    color: var(--halo-accent);
  }
  .beside {
    color: var(--halo-accent);
  }
  .depth > button,
  .mirror > button {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.2rem 0.45rem;
    border: 1px solid var(--halo-border);
    border-radius: 5px;
    background: none;
    color: var(--halo-text-muted);
    font: inherit;
    cursor: pointer;
    white-space: nowrap;
  }
  .depth > button:hover:not(:disabled),
  .mirror > button:hover {
    color: var(--halo-text-main);
  }
  .depth > button.on,
  .mirror > button.on {
    border-color: var(--halo-accent);
    background: var(--halo-accent-soft);
    color: var(--halo-accent);
  }
  .depth > button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .depth > button:focus-visible,
  .mirror > button:focus-visible {
    outline: 2px solid var(--halo-accent);
    outline-offset: 1px;
  }
</style>
