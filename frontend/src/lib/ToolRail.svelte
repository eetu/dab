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
  import PaintRoller from "@lucide/svelte/icons/paint-roller";
  import Pencil from "@lucide/svelte/icons/pencil";
  import PictureInPicture from "@lucide/svelte/icons/picture-in-picture-2";
  import Pipette from "@lucide/svelte/icons/pipette";
  import Square from "@lucide/svelte/icons/square";
  import SquareDashed from "@lucide/svelte/icons/square-dashed";
  import Mirror from "@lucide/svelte/icons/triangles-centerline-dashed-horizontal";
  import ZoomIn from "@lucide/svelte/icons/zoom-in";
  import ZoomOut from "@lucide/svelte/icons/zoom-out";

  import {
    brushSize,
    editor,
    halvesNow,
    onSlices,
    perspective,
    setBrush,
    setTool,
    toggleMirror,
    type Tool,
    TOOL_GROUPS,
    type ToolEntry,
    toolMore,
    toolNow,
    turning,
  } from "./editor.svelte";
  import IconButton from "./IconButton.svelte";
  import { type MenuItem, openMenu } from "./menu.svelte";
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

  const SIZES = [1, 2, 3, 4, 6, 8, 12, 16];
  /** What a tool is set to, to choose from: its size, or its two ways. */
  function settings(t: ToolEntry): MenuItem[] {
    const choice = (label: string, now: boolean, hint: string | undefined, run: () => void) => ({
      label,
      hint: now ? "now" : hint,
      disabled: now,
      run,
    });
    const key = t.key.toUpperCase();
    if (t.other)
      return [false, true].map((other) =>
        choice(
          other ? t.other!.label : t.label,
          !!editor.other[t.id] === other,
          other ? `⇧${key}` : key,
          () => setTool(t.id, other),
        ),
      );
    if (!(t.id in editor.brush)) return [];
    return SIZES.map((size) =>
      choice(`${size} px`, brushSize(t.id) === size, undefined, () => {
        setTool(t.id);
        setBrush(t.id, size);
      }),
    );
  }

  function toolMenu(e: MouseEvent, t: ToolEntry) {
    const items = settings(t);
    if (items.length && !turning.on && !perspective.on)
      openMenu(e, t.other ? t.label : `${t.label} size`, items);
  }
</script>

<!-- IconButton like every other icon in the app — this rail was the last place
     hand-rolling its own, with its own idea of "on". -->
<nav class="rail" aria-label="Tools">
  {#each TOOL_GROUPS as group, i (i)}
    {#if i}<div class="sep"></div>{/if}
    {#each group as t (t.id)}
      {const Icon = $derived(ICONS[t.id])}
      {const through = $derived(t.id === "select" && editor.through && onSlices())}
      {const other = $derived(!!t.other && !!editor.other[t.id])}
      {const now = $derived(toolNow(t))}
      {const size = $derived(brushSize(t.id))}
      <IconButton
        pill
        label={t.label}
        hint={[
          `${now.label}: ${now.hint} (${now.key})`,
          ...toolMore(t).map(([press, does]) => `${press} ${does}`),
        ].join("\n")}
        active={editor.tool === t.id}
        onclick={() => setTool(t.id)}
        oncontextmenu={(e) => toolMenu(e, t)}
      >
        {#if through}
          <span class="raised"><ThroughIcon /></span>
        {:else if other && t.id === "fill"}
          <span class="raised"><PaintRoller size={18} /></span>
        {:else if other}
          <span class="raised"><Icon size={18} fill="currentColor" /></span>
        {:else}
          <Icon size={18} />
        {/if}
        {#if size > 1}<span class="size">{size}</span>{/if}
        <!-- The shortcut, on the button. Ten icons in a rail is past the point
             where a tooltip is discovery: the letter is how these get learned. -->
        <span class={["key", { lit: editor.tool === t.id }]}>{now.key}</span>
      </IconButton>
    {/each}
  {/each}

  <!-- With Mark: an aid to every tool. -->
  <IconButton
    pill
    label="Mirror"
    hint="Mirror: draws a mirrored copy on the other half (S)"
    disabled={turning.on || perspective.on}
    active={halvesNow().length > 0}
    onclick={toggleMirror}
  >
    <Mirror size={18} />
    <span class={["key", { lit: halvesNow().length > 0 }]}>s</span>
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
    /* Ten tools plus the view controls is taller than a short window, and a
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
  /* How wide the tool draws, in cells. */
  .size {
    position: absolute;
    left: 0.1rem;
    top: 0;
    font-size: 0.55rem;
    font-variant-numeric: tabular-nums;
    line-height: 1;
    color: var(--halo-text-muted);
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
