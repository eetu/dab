<script lang="ts">
  // What there is to set on what the canvas shows: in depth, the slice looked at, counted from the side
  // it is drawn from, and whether the sprite is cut open there in 3D and from which side, on the canvas
  // and in the 3D panel alike; then, with a part in hand, the slices it takes, which are stepped apart from that, and how
  // clear what covers it is in 3D, and else what shows beside the slice and whether a selection takes
  // every one; and on any sprite its marks, and which halves are mirrored. In a row of its own above the
  // canvas rather than over it: it is there all the time, and would hide the cells under it. The row is
  // as high whatever is in hand, so the canvas never moves: what has no room in words is an icon.
  import ArrowDownLeft from "@lucide/svelte/icons/arrow-down-left";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Crosshair from "@lucide/svelte/icons/crosshair";
  import Layers from "@lucide/svelte/icons/layers";
  import FrontBack from "@lucide/svelte/icons/layers-2";
  import LeftRight from "@lucide/svelte/icons/square-split-horizontal";
  import TopBottom from "@lucide/svelte/icons/square-split-vertical";
  import { depthOf, type Halves, halvesOf, levelOf, type Way } from "dab-core";

  import CutIcon from "./CutIcon.svelte";
  import {
    editor,
    halvesNow,
    inDepth,
    marks,
    mirrorNode,
    noThrough,
    nudgePart,
    onSlices,
    partBox,
    perspective,
    pickedPaths,
    pickUnlike,
    setThrough,
    slicesBeside,
    sliceWord,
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
  import { cutFrom, isTurned, noBeside, space, wayNow } from "./space.svelte";
  import ThroughIcon from "./ThroughIcon.svelte";

  const deep = $derived(inDepth() && depthOf(editor.sprite) > 1);
  /** The slice looked at; null on a level, which has none. */
  const n = $derived(levelOf(editor.path) === null ? stageSlice() : null);
  const last = $derived(depthOf(editor.sprite) - 1);
  const name = $derived(
    n ? editor.sprite.slices?.[n - 1]?.name : n === 0 ? editor.sprite.front : undefined,
  );
  const at = $derived(n === null ? "–" : String(n));
  const word = $derived(sliceWord());
  const Word = $derived(word === "layer" ? "Layer" : "Section");
  /** The parts in hand, and the slices they take between them. */
  const held = $derived.by(() => {
    const boxes = pickedPaths().flatMap((path) => partBox(path) ?? []);
    if (!boxes.length) return null;
    const from = Math.min(...boxes.map((b) => b.z));
    const to = Math.max(...boxes.map((b) => b.z + b.deep - 1));
    return {
      name: boxes.length > 1 ? `${boxes.length} parts` : editor.path.at(-1),
      takes: from + (to > from ? `–${to}` : ""),
    };
  });

  /** As the button in the rail has it: with the pencil in hand, what Select and Move are to do next. */
  const through = $derived(editor.through && onSlices());

  /** Why nothing in 3D is in sight, turned on the canvas or in its panel, or null. */
  const flat = $derived(
    isTurned() || (!panels.folded.voxels && showing("right"))
      ? null
      : "Shows in 3D: drag the axes, or open the 3D panel",
  );
  const noCut = $derived(n === null ? "a size has no layers" : flat);
  const clear = $derived(Math.round(panels.clear * 100));

  const CUTS: { id: Way | "off"; label: string; short?: string; hint: string }[] = [
    { id: "off", label: "Off", hint: "The whole sprite in 3D" },
    {
      id: "back",
      label: "Front",
      short: "F",
      hint: "In 3D, the sprite is cut open where you draw, from the front",
    },
    {
      id: "down",
      label: "Top",
      short: "T",
      hint: "In 3D, the sprite is cut open where you draw, from the top",
    },
    {
      id: "left",
      label: "Side",
      short: "S",
      hint: "In 3D, the sprite is cut open where you draw, from the side",
    },
  ];
  /** Cut another way, the canvas turns with it, which not every sprite can. */
  const cuts = $derived(
    CUTS.map((c) => ({ ...c, why: c.id === "off" || c.id === wayNow() ? null : unturnable() })),
  );

  const HALVES: Record<Halves, { label: string; icon: typeof Layers }> = {
    "left-right": { label: "Left and right", icon: LeftRight },
    "top-bottom": { label: "Top and bottom", icon: TopBottom },
    "front-back": { label: "Front and back", icon: FrontBack },
  };
  const mirrored = $derived(halvesNow());
  const beside = $derived(slicesBeside());
  const apart = $derived(mirrored.reduce((sum, halves) => sum + unlikeNow(halves).length, 0));

  let row: HTMLElement | null = $state(null);
  let room = $state(0);
  /** How far the words give way, at most: to fit, in the order of the styles below. */
  const TIGHTEST = 3;
  let tight = $state(0);
  $effect(() => {
    // All that the row's length goes by.
    void [room, deep, at, name, beside.length, held?.name, held?.takes, mirrored.length, apart];
    if (!row) return;
    let k = 0;
    for (; ; k++) {
      row.dataset.tight = String(k);
      if (k === TIGHTEST || row.scrollWidth <= row.clientWidth) break;
    }
    tight = k;
  });
</script>

<!-- Inert while a turn or the perspective brush has the canvas: what is on it is a preview. -->
<div
  class="depth"
  role="group"
  aria-label="Depth, marks and mirror"
  inert={turning.on || perspective.on}
  data-tight={tight}
  bind:this={row}
  bind:clientWidth={room}
>
  {#if deep}
    <!-- The file's own layers, counted as the side panel has them, or from another side the sections
         across them: two words, as the count is another one too. -->
    <div class="step" role="group" aria-label={Word} data-testid="depth">
      <span class="title word-now">{Word}</span>
      <IconButton
        size="sm"
        ghost
        label={`Previous ${word}`}
        hint={`Previous ${word} (<)`}
        disabled={!n}
        onclick={() => stepSlice(-1)}
      >
        <ChevronLeft size={14} />
      </IconButton>
      <output
        title={`The ${word} you ${held ? "look at" : "draw on"} (0 is the ${editor.side})` +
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
        label={`Next ${word}`}
        hint={`Next ${word} (>)`}
        disabled={n === null || n === last}
        onclick={() => stepSlice(1)}
      >
        <ChevronRight size={14} />
      </IconButton>
    </div>
    <div class={["cut", { off: !!noCut }]}>
      <CutIcon size={13} /> <span class="word">Cross-section</span>
      <SegmentedControl
        label="Cross-section"
        options={cuts}
        value={space.cut && !noCut ? wayNow() : "off"}
        disabled={noCut}
        onchange={(id) => cutFrom(id === "off" ? null : (id as Way))}
      />
    </div>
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
          title={`The ${word}s that ${held.name} ${pickedPaths().length > 1 ? "span" : "spans"}`}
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
      <label
        class={["clear", { off: !!flat }]}
        title={flat ?? "How see-through whatever covers the selected part is, in 3D"}
      >
        <span class="first">Transparency</span>
        <!-- Let go of, it gives the keys back: the arrows are the part's. -->
        <input
          type="range"
          min="0"
          max="100"
          step="5"
          value={clear}
          aria-label="Transparency"
          disabled={!!flat}
          oninput={(e) => setClear(Number(e.currentTarget.value) / 100)}
          onpointerup={(e) => e.currentTarget.blur()}
        />
        <span class="word percent">{clear}%</span>
      </label>
    {:else}
      <button
        class={{ on: editor.neighbours && !noBeside() }}
        aria-label={`Adjacent ${word}s`}
        aria-pressed={editor.neighbours && !noBeside()}
        disabled={!!noBeside()}
        title={noBeside() ??
          `Onion skin for ${word}s: the one before in blue, the one after in green (⇧N)`}
        onclick={() => (editor.neighbours = !editor.neighbours)}
      >
        <Layers size={13} /> <span class="word">Adjacent {word}s</span>
      </button>
      <button
        class={{ on: through }}
        aria-label="Select through"
        aria-pressed={through}
        disabled={!!noThrough()}
        title={noThrough() ?? `Select and move pixels on every ${word}, not on this one alone (⇧M)`}
        onclick={() => (through ? setThrough(false) : toggleThrough())}
      >
        <ThroughIcon size={13} /> <span class="word">Select through</span>
      </button>
    {/if}
  {/if}
  <!-- At the far end, and growing to the left, so that nothing shifts under the pointer. -->
  <div class="guides">
    <button
      class={{ on: marks.shown && marks.list.length }}
      aria-label="Marks"
      aria-pressed={marks.shown && !!marks.list.length}
      disabled={!marks.list.length}
      title={marks.list.length ? "Show or hide the marks (⇧K)" : "No marks yet: Mark (K) makes one"}
      onclick={() => (marks.shown = !marks.shown)}
    >
      <Crosshair size={13} /> <span class="first">Marks</span>
    </button>
    <div class="mirror" role="group" aria-label="Mirrored halves">
      {#if apart}
        <button
          title={`Select the cells that differ. Click again for the next ${word}`}
          onclick={pickUnlike}
        >
          {apart}
          <span class="word">{apart === 1 ? "cell" : "cells"}</span>
          {apart === 1 ? "differs" : "differ"}
        </button>
        <button title="Copy one half over the other" onclick={openMirror}>Copy a half…</button>
      {:else if mirrored.length}
        <span class="name">alike</span>
      {/if}
      <span class="title" title="Draws a mirrored copy on the other half (S)">Mirror</span>
      {#each halvesOf(mirrorNode()) as halves (halves)}
        {const { label, icon: Icon } = $derived(HALVES[halves])}
        <IconButton
          size="sm"
          {label}
          hint={`Mirror between ${label.toLowerCase()}`}
          active={mirrored.includes(halves)}
          onclick={() => toggleHalves(halves)}
        >
          <Icon size={13} />
        </IconButton>
      {/each}
    </div>
  </div>
</div>

<style>
  .depth {
    display: flex;
    flex: none;
    align-items: center;
    gap: 0.6rem;
    box-sizing: border-box;
    height: 2.1rem;
    padding: 0 0.6rem;
    border-bottom: 1px solid var(--halo-border);
    background: var(--halo-bg-light);
    font-size: 0.72rem;
    white-space: nowrap;
    /* Past the tightest it scrolls, without a bar that would cover it. */
    overflow: auto hidden;
    scrollbar-width: none;
  }
  .depth > :global(*) {
    flex: none;
  }
  /* Short of room, the words go that an icon or the picture says too. */
  .depth:not([data-tight="0"]) .first,
  .depth:is([data-tight="2"], [data-tight="3"]) .word,
  .depth:is([data-tight="2"], [data-tight="3"]) :global(.full),
  .depth[data-tight="3"] :is(.name, .title) {
    display: none;
  }
  .depth:is([data-tight="2"], [data-tight="3"]) :global(.short) {
    display: inline;
  }
  .depth:is([data-tight="2"], [data-tight="3"]),
  .depth:is([data-tight="2"], [data-tight="3"]) .guides {
    gap: 0.35rem;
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
    /* Room for 99 / 99, so the arrows stay under the pointer as it counts. */
    min-width: 3.8rem;
    color: var(--halo-text-main);
    font-variant-numeric: tabular-nums;
  }
  /* As wide for either word, so that a turn moves nothing after it. */
  .word-now {
    min-width: 2.9rem;
  }
  .name {
    max-width: 7rem;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--halo-text-light);
  }
  .guides {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin-left: auto;
  }
  .mirror {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }
  .title {
    margin: 0 0.1rem;
    color: var(--halo-text-muted);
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
  .clear.off,
  .cut.off > :not(:global(.seg)) {
    opacity: 0.45;
  }
  .clear input {
    width: 6rem;
    accent-color: var(--halo-accent);
  }
  .depth[data-tight="3"] .clear input {
    width: 4rem;
  }
  .percent {
    min-width: 2.4rem;
    color: var(--halo-text-main);
    font-variant-numeric: tabular-nums;
  }
  button {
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
  button:hover:not(:disabled) {
    color: var(--halo-text-main);
  }
  button.on {
    border-color: var(--halo-accent);
    background: var(--halo-accent-soft);
    color: var(--halo-accent);
  }
  button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  button:focus-visible {
    outline: 2px solid var(--halo-accent);
    outline-offset: 1px;
  }
</style>
