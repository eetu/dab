<script lang="ts">
  // The 3D view: a sprite in depth — its grid in front, its slices behind, a pixel a
  // voxel — turned to be looked at from any side; the question a column of slices
  // cannot answer is what they make. Only a sprite with slices has one, and it shows
  // the frame on the strip, since a frame is still a moment. A panel of the Subject column, because
  // it is a view of the subject: the whole of it, as playing shows the whole, with the
  // part in hand seen through what is before it. It follows every stroke, variant and hidden part as it lands.
  // Drag in it to turn it, double-click to look square on; it zooms and pans as the
  // canvas does, and turns about what is in the middle, so a detail zoomed in on
  // stays in sight from every side. The slice the canvas is at is outlined in it, and dragged to go to
  // another. Cut open there, it shows its inside, where a hole through its skin or a wall that stops
  // short is seen as no one slice shows it. There is one cut, the canvas's, so what sets it is above the
  // canvas (`DepthBar.svelte`) and not in here.
  import Maximize from "@lucide/svelte/icons/maximize";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import { depthOf } from "dab-core";

  import CutLine from "./CutLine.svelte";
  import { editor } from "./editor.svelte";
  import { twoFingers, zoomAndPan } from "./gestures";
  import IconButton from "./IconButton.svelte";
  import Panel from "./Panel.svelte";
  import { panels, setVoxelOrbit } from "./panels.svelte";
  import SelectionBox from "./SelectionBox.svelte";
  import { partNow, sectionNow, space, voxelsNow } from "./space.svelte";
  import { viewport } from "./viewport.svelte";
  import {
    fitOf,
    type Look,
    moved,
    type Orbit,
    renderVoxels,
    surfaceAt,
    throughTo,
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
  $effect(() => {
    void editor.opened;
    look = WHOLE;
  });

  /** Radians a pixel dragged; and how far over or under it may be looked at. */
  const TURN = 0.012;
  const TOP = 1.5;
  /** The closest look, px a voxel. */
  const CLOSEST = 48;

  const voxels = $derived(voxelsNow());
  /** Where it is cut across, if it is: the canvas's own cut. */
  const section = $derived(space.cut ? sectionNow() : null);
  const orbit = $derived(turning?.now ?? panels.voxels);
  const side = $derived(Math.max(1, Math.floor(room)));
  const fit = $derived(fitOf(voxels, side));
  const scale = $derived(fit * look.zoom);

  $effect(() => {
    const el = canvas;
    if (!el) return;
    if (el.width !== side) el.width = el.height = side;
    const seen = (v: typeof voxels) => renderVoxels(v, orbit, side, scale, look.at, section);
    const part = partNow();
    const picture = part ? throughTo(seen(voxels), seen(part), panels.clear) : seen(voxels);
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
      <IconButton size="sm" ghost label="Front view" onclick={squareOn}>
        <RotateCcw size={13} />
      </IconButton>
    {/snippet}
    <div class="art backdrop" data-testid="voxels" bind:clientWidth={room}>
      <canvas
        bind:this={canvas}
        data-testid="voxels-canvas"
        class={{ hand: panning || viewport.hand }}
        title="Drag to turn, double-click for the front. Pinch to zoom, scroll to pan"
        style:width={`${side}px`}
        style:height={`${side}px`}
        onpointerdown={down}
        onpointermove={move}
        onpointerup={up}
        onpointercancel={up}
        ondblclick={squareOn}
        {...gestures}
      ></canvas>
      <svg viewBox={`${-side / 2} ${-side / 2} ${side} ${side}`} width={side} aria-hidden="true">
        <SelectionBox {orbit} at={look.at} {scale} />
        <CutLine {orbit} at={look.at} {scale} {...gestures} />
      </svg>
    </div>
  </Panel>
{/if}

<style>
  .art {
    display: grid;
    place-items: center;
    border-radius: 4px;
    overflow: hidden;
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
  /* What is outlined, over the picture. */
  .art > :global(*) {
    grid-area: 1 / 1;
  }
  svg {
    pointer-events: none;
  }
</style>
