<script lang="ts">
  // What there is to set on a sprite in depth: the slice looked at, counted from the side it is drawn
  // from, whether the sprite is cut open there in 3D and from which side, on the canvas and in the 3D
  // panel alike, what shows beside it, and whether a selection takes every slice; with a part in hand the
  // slices it takes, which are stepped apart from that, and how clear what covers it is in 3D; and on
  // any sprite its marks, and which halves are mirrored. In words, and in a row of its own above the
  // canvas rather than over it: it is there all the time, and would hide the cells under it.
  import ArrowDownLeft from "@lucide/svelte/icons/arrow-down-left";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Crosshair from "@lucide/svelte/icons/crosshair";
  import Layers from "@lucide/svelte/icons/layers";
  import Mirror from "@lucide/svelte/icons/triangles-centerline-dashed-horizontal";
  import { depthOf, type Halves, halvesOf, levelOf, type Way } from "dab-core";

  import {
    editor,
    halvesNow,
    inDepth,
    marks,
    mirrorNode,
    noNeighbours,
    noThrough,
    nudgePart,
    onSlices,
    partBox,
    perspective,
    pickedPaths,
    pickUnlike,
    setThrough,
    slicesBeside,
    stageSlice,
    stepSlice,
    toggleHalves,
    toggleThrough,
    turning,
    unlikeNow,
    unturnable,
  } from "./editor.svelte";
  import IconButton from "./IconButton.svelte";
  import { openMirror } from "./mirror.svelte";
  import { panels, setClear, showing } from "./panels.svelte";
  import SegmentedControl from "./SegmentedControl.svelte";
  import { cutFrom, isTurned, space, wayNow } from "./space.svelte";
  import ThroughIcon from "./ThroughIcon.svelte";

  /** The slice looked at; null on a level, which has none. */
  const n = $derived(levelOf(editor.path) === null ? stageSlice() : null);
  const last = $derived(depthOf(editor.sprite) - 1);
  const name = $derived(n ? editor.sprite.slices?.[n - 1]?.name : undefined);
  /** Numbered as the tree does it: the front is no slice of its own there. */
  const numbered = (i: number) => (i > 0 ? `#${i}` : String(i));
  const at = $derived(n === null ? "–" : numbered(n));
  /** The parts in hand, and the slices they take between them. */
  const held = $derived.by(() => {
    const boxes = pickedPaths().flatMap((path) => partBox(path) ?? []);
    if (!boxes.length) return null;
    const from = Math.min(...boxes.map((b) => b.z));
    const to = Math.max(...boxes.map((b) => b.z + b.deep - 1));
    return {
      name: boxes.length > 1 ? `${boxes.length} parts` : editor.path.at(-1),
      takes: numbered(from) + (to > from ? `–${to}` : ""),
    };
  });

  /** As the button in the rail has it: with the pencil in hand, what Select and Move are to do next. */
  const through = $derived(editor.through && onSlices());

  /** Whether a picture in 3D is in sight, turned on the canvas or in its panel. */
  const in3D = $derived(isTurned() || (!panels.folded.voxels && showing("right")));
  const clear = $derived(Math.round(panels.clear * 100));

  const CUTS: { id: Way | "off"; label: string; hint: string }[] = [
    { id: "off", label: "Off", hint: "The whole sprite in 3D" },
    { id: "back", label: "Front", hint: "Cut open from the front at this slice, in 3D" },
    { id: "down", label: "Top", hint: "Cut open from the top at this slice, in 3D" },
    { id: "left", label: "Side", hint: "Cut open from the side at this slice, in 3D" },
  ];
  /** Cut another way, the canvas turns with it, which not every sprite can. */
  const cuts = $derived(
    CUTS.map((c) => ({ ...c, why: c.id === "off" || c.id === wayNow() ? null : unturnable() })),
  );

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
            label="Previous slice"
            hint="Previous slice (<)"
            disabled={!n}
            onclick={() => stepSlice(-1)}
          >
            <ChevronLeft size={14} />
          </IconButton>
          <output
            title={`Slice you ${held ? "look at" : "draw on"}, counted from the ${editor.side}` +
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
            label="Next slice"
            hint="Next slice (>)"
            disabled={n === null || n === last}
            onclick={() => stepSlice(1)}
          >
            <ChevronRight size={14} />
          </IconButton>
        </div>
        {#if in3D}
          <div class="cut">
            Cross-section
            <SegmentedControl
              label="Cross-section"
              options={cuts}
              value={space.cut && n !== null ? wayNow() : "off"}
              disabled={n === null ? "a level has no slices" : null}
              onchange={(id) => cutFrom(id === "off" ? null : (id as Way))}
            />
          </div>
        {/if}
        {#if !isTurned()}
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
          class:on={through}
          aria-pressed={through}
          disabled={!!noThrough()}
          title={noThrough() ?? "Select and move pixels on every slice, not on this one alone (⇧M)"}
          onclick={() => (through ? setThrough(false) : toggleThrough())}
        >
          <ThroughIcon size={13} /> Select through
        </button>
        {#if held}
          <div class="step" role="group" aria-label="Part">
            <IconButton
              size="sm"
              ghost
              label="Nearer"
              hint="Move the part nearer (⌥↓)"
              onclick={() => nudgePart(0, 0, -1)}
            >
              <ArrowDownLeft size={14} />
            </IconButton>
            <output
              title={`Slices that ${held.name} ${pickedPaths().length > 1 ? "take" : "takes"}`}
            >
              <span class="name">{held.name}</span>
              {held.takes}
            </output>
            <IconButton
              size="sm"
              ghost
              label="Deeper"
              hint="Move the part deeper (⌥↑)"
              onclick={() => nudgePart(0, 0, 1)}
            >
              <ArrowUpRight size={14} />
            </IconButton>
          </div>
        {/if}
        {#if held && in3D}
          <label class="clear" title="How clear what covers the selected part is in 3D">
            Transparency
            <!-- Let go of, it gives the keys back: the arrows are the part's. -->
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={clear}
              aria-label="Transparency"
              oninput={(e) => setClear(Number(e.currentTarget.value) / 100)}
              onpointerup={(e) => e.currentTarget.blur()}
            />
            <span class="percent">{clear}%</span>
          </label>
        {/if}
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
  .cut,
  .clear {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    color: var(--halo-text-muted);
  }
  .clear input {
    width: 6rem;
    accent-color: var(--halo-accent);
  }
  .percent {
    min-width: 2.4rem;
    color: var(--halo-text-main);
    font-variant-numeric: tabular-nums;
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
