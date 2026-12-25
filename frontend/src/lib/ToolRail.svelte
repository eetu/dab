<script lang="ts">
  // The tool rail, after nib's: icons with the shortcut in the tooltip, the
  // active one pressed. A rail rather than a row of words because the tools are
  // reached constantly and a shape is faster to hit than a label.
  import Circle from "@lucide/svelte/icons/circle";
  import Crosshair from "@lucide/svelte/icons/crosshair";
  import Eraser from "@lucide/svelte/icons/eraser";
  import Maximize from "@lucide/svelte/icons/maximize";
  import Minus from "@lucide/svelte/icons/minus";
  import MousePointer2 from "@lucide/svelte/icons/mouse-pointer-2";
  import PaintBucket from "@lucide/svelte/icons/paint-bucket";
  import Pencil from "@lucide/svelte/icons/pencil";
  import PictureInPicture from "@lucide/svelte/icons/picture-in-picture-2";
  import Pipette from "@lucide/svelte/icons/pipette";
  import Square from "@lucide/svelte/icons/square";
  import SquareDashed from "@lucide/svelte/icons/square-dashed";
  import Mirror from "@lucide/svelte/icons/triangles-centerline-dashed-horizontal";
  import ZoomIn from "@lucide/svelte/icons/zoom-in";
  import ZoomOut from "@lucide/svelte/icons/zoom-out";

  import {
    editor,
    goesThrough,
    halvesNow,
    noThrough,
    perspective,
    setTool,
    toggleMirror,
    toggleThrough,
    type Tool,
    TOOLS,
    turning,
  } from "./editor.svelte";
  import IconButton from "./IconButton.svelte";
  import { panels, toggleLoupe } from "./panels.svelte";
  import { fitView, zoomIn, zoomNow, zoomOut } from "./space.svelte";
  import ThroughIcon from "./ThroughIcon.svelte";

  const ICONS: Record<Tool, typeof Pencil> = {
    pencil: Pencil,
    eraser: Eraser,
    fill: PaintBucket,
    picker: Pipette,
    line: Minus,
    rect: Square,
    ellipse: Circle,
    select: SquareDashed,
    move: MousePointer2,
    mark: Crosshair,
  };
</script>

<!-- IconButton like every other icon in the app — this rail was the last place
     hand-rolling its own, with its own idea of "on". -->
<nav class="rail" aria-label="Tools">
  {#each TOOLS as t (t.id)}
    {@const Icon = ICONS[t.id]}
    <IconButton
      pill
      label={t.label}
      hint={[
        `${t.label}: ${t.hint} (${t.key.toUpperCase()})`,
        ...(t.more ?? []).map(([press, does]) => `${press} ${does}`),
      ].join("\n")}
      active={editor.tool === t.id}
      onclick={() => setTool(t.id)}
    >
      <Icon size={18} />
      <!-- The shortcut, on the button. Eight icons in a rail is past the point
           where a tooltip is discovery: the letter is how these get learned. -->
      <span class="key" class:lit={editor.tool === t.id}>{t.key}</span>
    </IconButton>
    <!-- Under the two it is for, on a sprite with another side to go through to. -->
    {#if t.id === "move" && editor.sprite.slices?.length}
      <IconButton
        pill
        label="Select through to the other side"
        hint={noThrough() ?? "Select through: takes every slice, front to back (⇧M)"}
        disabled={!!noThrough()}
        active={goesThrough()}
        onclick={toggleThrough}
      >
        <span class="raised"><ThroughIcon /></span>
        <span class="key" class:lit={goesThrough()}>⇧m</span>
      </IconButton>
    {/if}
  {/each}

  <div class="sep"></div>

  <!-- Of every tool rather than one, so in a group of its own. -->
  <IconButton
    pill
    label="Mirror"
    hint="Mirror: draws a mirrored copy on the other half (X)"
    disabled={turning.on || perspective.on}
    active={halvesNow().length > 0}
    onclick={toggleMirror}
  >
    <Mirror size={18} />
    <span class="key" class:lit={halvesNow().length > 0}>x</span>
  </IconButton>

  <div class="sep"></div>

  <IconButton pill label="Zoom in" hint="Zoom in (+)" onclick={zoomIn}>
    <ZoomIn size={18} />
  </IconButton>
  <IconButton pill label="Zoom out" hint="Zoom out (−)" onclick={zoomOut}>
    <ZoomOut size={18} />
  </IconButton>
  <IconButton pill label="Fit to view" hint="Fit to view (0)" onclick={fitView}>
    <Maximize size={18} />
  </IconButton>
  <!-- With the view controls, because that is what it is: a second view of the
       same sprite, at the size a consumer draws it. -->
  <IconButton
    pill
    active={panels.loupe.on}
    label="Loupe"
    hint={`Loupe: shows the sprite at ×${panels.loupe.zoom} over the canvas`}
    onclick={() => toggleLoupe()}
  >
    <PictureInPicture size={18} />
  </IconButton>
  <span class="zoom">×{Math.round(zoomNow() * 10) / 10}</span>
</nav>

<style>
  .rail {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.25rem;
    padding: 0.5rem 0.35rem;
    /* Eight tools plus the view controls is taller than a short window, and a
       grid item that cannot shrink grows the whole app instead of scrolling. */
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: none;
    background: var(--halo-bg-light);
    border-left: 1px solid var(--halo-border);
  }
  .sep {
    width: 60%;
    height: 1px;
    background: var(--halo-border);
    margin: 0.35rem 0;
  }
  .key {
    position: absolute;
    right: 0.05rem;
    bottom: -0.05rem;
    font-size: 0.55rem;
    line-height: 1;
    text-transform: uppercase;
    color: var(--halo-text-light);
    pointer-events: none;
  }
  /* Clear of a shortcut two characters wide. */
  .raised {
    translate: -2px -3px;
  }
  .key.lit {
    color: var(--halo-accent);
  }
  .zoom {
    font-size: 0.7rem;
    color: var(--halo-text-light);
    font-variant-numeric: tabular-nums;
  }
</style>
