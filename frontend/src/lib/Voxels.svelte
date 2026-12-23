<script lang="ts">
  // The 3D view: a sprite in depth — its grid in front, its slices behind, a pixel a
  // voxel — turned to be looked at from any side; the question a column of slices
  // cannot answer is what they make. Only a sprite with slices has one, and it shows
  // the frame on the strip, since a frame is still a moment. A panel of the Subject column, because
  // it is a view of the subject: the whole of it, as playing shows the whole, whatever
  // part is in hand. It follows every stroke, variant and hidden part as it lands.
  // Drag in it to turn it, double-click to look square on; it zooms and pans as the
  // canvas does, and turns about what is in the middle, so a detail zoomed in on
  // stays in sight from every side. Cut across, it shows its inside, where a hole through its
  // skin or a wall that stops short is seen as no one slice shows it.
  import Maximize from "@lucide/svelte/icons/maximize";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import { depthOf, sliceOf, voxelsOf, type Way, wayOf } from "dab-core";
  import { untrack } from "svelte";

  import { editor, pathKey, resolvePart, shownFrame, shownVariant } from "./editor.svelte";
  import { twoFingers, zoomAndPan } from "./gestures";
  import IconButton from "./IconButton.svelte";
  import Panel from "./Panel.svelte";
  import { panels, setVoxelOrbit } from "./panels.svelte";
  import SegmentedControl from "./SegmentedControl.svelte";
  import { viewport } from "./viewport.svelte";
  import {
    fitOf,
    layersOf,
    type Look,
    moved,
    type Orbit,
    planeOf,
    renderVoxels,
    type Section,
    surfaceAt,
    WHOLE,
    zoomed,
  } from "./voxels";

  let canvas: HTMLCanvasElement | null = $state(null);
  /** How wide the panel's body is, px: the picture is that square. */
  let room = $state(0);
  /** A turn in progress: where it began and the orbit it began from. Kept here while
   *  the pointer moves and remembered when it lets go. */
  let turning = $state<{ x: number; y: number; from: Orbit; now: Orbit } | null>(null);
  let panning = $state(false);
  /** How closely it is looked at: the document's, so another one opens whole. */
  let look = $state.raw<Look>(WHOLE);
  /** Where it is cut across, if it is. */
  let cut = $state.raw<Section | null>(null);
  $effect(() => {
    void editor.opened;
    untrack(() => {
      look = WHOLE;
      cut = null;
    });
  });

  const CUTS: { id: Way | "whole"; label: string; hint: string }[] = [
    { id: "whole", label: "Whole", hint: "Not cut" },
    { id: "back", label: "Front", hint: "Cut across, from the front" },
    { id: "down", label: "Top", hint: "Cut across, from the top" },
    { id: "left", label: "Side", hint: "Cut across, from the side" },
  ];

  /** Radians a pixel dragged; and how far over or under it may be looked at. */
  const TURN = 0.012;
  const TOP = 1.5;
  /** The closest look, px a voxel. */
  const CLOSEST = 48;

  const voxels = $derived(
    voxelsOf(editor.sprite, {
      resolve: resolvePart,
      variant: shownVariant(),
      hidden: (path) => !!editor.hidden[pathKey(path)],
      frame: shownFrame(),
    }),
  );
  const layers = $derived(cut ? layersOf(voxels, cut.face) : 0);
  /** The cut, where there still is a layer: slices may have been taken out since. */
  const section = $derived(cut && { ...cut, at: Math.min(cut.at, layers - 1) });
  /** Whether the cut goes along the slices as they are drawn now, so its layer is one of them. */
  const alongSlices = $derived(cut?.face === wayOf(editor.sprite));
  const orbit = $derived(turning?.now ?? panels.voxels);
  const side = $derived(Math.max(1, Math.floor(room)));
  const fit = $derived(fitOf(voxels, side));
  const scale = $derived(fit * look.zoom);

  $effect(() => {
    const el = canvas;
    if (!el) return;
    if (el.width !== side) el.width = el.height = side;
    const picture = renderVoxels(voxels, orbit, side, scale, look.at, section);
    el.getContext("2d")?.putImageData(picture, 0, 0);
  });

  function zoomAt(factor: number, p: { clientX: number; clientY: number }) {
    const box = canvas?.getBoundingClientRect();
    if (!box) return;
    const dx = (p.clientX - box.left - box.width / 2) / scale;
    const dy = (box.top + box.height / 2 - p.clientY) / scale;
    look = zoomed(voxels, orbit, look, factor, CLOSEST / fit, dx, dy);
  }

  /** By `dx`, `dy` pixels, if there is more than the picture shows. */
  function pan(dx: number, dy: number): boolean {
    if (look.zoom === 1) return false;
    look = { ...look, at: moved(voxels, orbit, look.at, -dx / scale, dy / scale) };
    return true;
  }

  const gestures = zoomAndPan(zoomAt, pan);
  const fingers = twoFingers(zoomAt, pan);

  /** What is in the middle is what it turns about from here on. */
  function pivot() {
    if (look.zoom > 1) look = { ...look, at: surfaceAt(voxels, orbit, look.at, section) };
  }

  function down(e: PointerEvent) {
    if (fingers.down(e)) {
      turnEnd();
      return;
    }
    panning = viewport.hand || e.button === 1;
    if (!panning) {
      if (e.button !== 0) return;
      pivot();
      turning = { x: e.clientX, y: e.clientY, from: orbit, now: orbit };
    }
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* a synthetic pointer: the drag still tracks, it just isn't captured */
    }
  }

  function move(e: PointerEvent) {
    if (fingers.move(e)) return;
    if (panning) pan(e.movementX, e.movementY);
    if (!turning) return;
    const { from } = turning;
    turning = {
      ...turning,
      now: {
        yaw: from.yaw + (e.clientX - turning.x) * TURN,
        pitch: Math.max(-TOP, Math.min(TOP, from.pitch + (e.clientY - turning.y) * TURN)),
      },
    };
  }

  function up(e: PointerEvent) {
    fingers.up(e);
    panning = false;
    turnEnd();
  }

  function turnEnd() {
    if (!turning) return;
    setVoxelOrbit(turning.now);
    turning = null;
  }

  /** Cut from `face`: at the slice in hand if it is one of those, else through the middle. */
  function cutFrom(face: Way | "whole") {
    if (face === "whole") {
      cut = null;
      return;
    }
    const drawn = face === wayOf(editor.sprite) ? sliceOf(editor.path) : null;
    cut = { face, at: drawn ?? Math.floor(layersOf(voxels, face) / 2) };
  }

  function squareOn() {
    pivot();
    setVoxelOrbit({ yaw: 0, pitch: 0 });
  }
</script>

{#if depthOf(editor.sprite) > 1}
  <Panel id="voxels" title="3D" badge={`${voxels.w}×${voxels.h}×${voxels.d}`}>
    {#snippet actions()}
      <IconButton
        size="sm"
        ghost
        label="Fit to panel"
        disabled={look.zoom === 1}
        onclick={() => (look = WHOLE)}
      >
        <Maximize size={13} />
      </IconButton>
      <IconButton size="sm" ghost label="Look square on" onclick={squareOn}>
        <RotateCcw size={13} />
      </IconButton>
    {/snippet}
    <div class="art" data-testid="voxels" bind:clientWidth={room}>
      <canvas
        bind:this={canvas}
        data-testid="voxels-canvas"
        class:hand={panning || viewport.hand}
        title="Drag to turn, double-click for square on; pinch or ⌘-wheel to zoom, scroll or Space-drag to pan"
        style:width={`${side}px`}
        style:height={`${side}px`}
        onpointerdown={down}
        onpointermove={move}
        onpointerup={up}
        onpointercancel={up}
        ondblclick={squareOn}
        {...gestures}
      ></canvas>
      {#if section}
        <svg viewBox={`${-side / 2} ${-side / 2} ${side} ${side}`} width={side} aria-hidden="true">
          <polygon
            points={planeOf(voxels, orbit, look.at, section)
              .map((p) => p.map((c) => c * scale))
              .join(" ")}
          />
        </svg>
      {/if}
    </div>
    <div class="cut">
      <SegmentedControl
        label="Cut it across"
        options={CUTS}
        value={cut?.face ?? "whole"}
        fill
        onchange={(id) => cutFrom(id as Way | "whole")}
      />
      {#if section}
        <label>
          <input
            type="range"
            min="0"
            max={layers - 1}
            value={section.at}
            aria-label="Where it is cut"
            oninput={(e) => (cut = { face: section.face, at: Number(e.currentTarget.value) })}
          />
          <output title={alongSlices ? "The slice it is cut at" : "The layer it is cut at"}>
            {alongSlices && section.at ? "#" : ""}{section.at}
          </output>
        </label>
      {/if}
    </div>
  </Panel>
{/if}

<style>
  /* A checker under it, as the loupe has: what is clear reads as clear. */
  .art {
    display: grid;
    place-items: center;
    border-radius: 4px;
    overflow: hidden;
    background-image:
      linear-gradient(45deg, #2a2a2a 25%, transparent 25%),
      linear-gradient(-45deg, #2a2a2a 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, #2a2a2a 75%),
      linear-gradient(-45deg, transparent 75%, #2a2a2a 75%);
    background-size: 8px 8px;
    background-position:
      0 0,
      0 4px,
      4px -4px,
      -4px 0;
    background-color: #1e1e1e;
  }
  canvas {
    display: block;
    image-rendering: pixelated;
    cursor: move;
    touch-action: none;
  }
  canvas.hand {
    cursor: grab;
  }
  /* The plane it is cut in, over the picture. */
  .art > :global(*) {
    grid-area: 1 / 1;
  }
  svg {
    pointer-events: none;
  }
  polygon {
    fill: none;
    stroke: var(--halo-accent);
    stroke-width: 1;
    stroke-dasharray: 4 3;
    stroke-linejoin: round;
  }
  .cut {
    display: grid;
    gap: 0.3rem;
    margin-top: 0.4rem;
  }
  .cut label {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
  .cut input {
    flex: 1;
    min-width: 0;
    accent-color: var(--halo-accent);
  }
  output {
    min-width: 1.6rem;
    text-align: right;
    font-size: 0.72rem;
    font-variant-numeric: tabular-nums;
    color: var(--halo-text-muted);
  }
</style>
