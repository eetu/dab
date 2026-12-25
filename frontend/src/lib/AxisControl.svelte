<script lang="ts">
  // The six sides of a thing in depth, as the ends of its axes: turned as it is, so where its front
  // or its top is shows at a glance. An end pressed turns the thing to that side to be drawn on, the
  // one toward you to its opposite. Dragged, it turns freely, to look at only, until it is let go
  // near a side.
  import Rotate3d from "@lucide/svelte/icons/rotate-3d";
  import { opposite, type Side, SIDES, uncuttable } from "dab-core";

  import { editor, inDepth, perspective, turning } from "./editor.svelte";
  import IconButton from "./IconButton.svelte";
  import {
    face,
    isTurned,
    letGo,
    lookAtWhole,
    orbitNow,
    space,
    TOWARD,
    turnBy,
    type View,
    viewNow,
  } from "./space.svelte";
  import { axesOf } from "./voxels";

  /** px from the middle to an end, and how far a press goes before it is a drag. */
  const ARM = 27;
  const SLOP = 3;

  /** The ends drawn solid and lettered; each has an open one opposite. */
  const SOLID: readonly Side[] = ["front", "top", "right"];
  const nameOf = (side: Side) => side[0].toUpperCase() + side.slice(1);

  const why = $derived(uncuttable(editor.sprite));
  const ends = $derived.by(() => {
    const { e, r, u } = axesOf(orbitNow());
    const along = (d: readonly number[], a: readonly number[]) =>
      d[0] * a[0] + d[1] * a[1] + d[2] * a[2];
    return SIDES.map((side) => {
      const d = TOWARD[side];
      return { side, x: along(d, r) * ARM, y: -along(d, u) * ARM, near: along(d, e) };
    });
  });
  /** Drawn on, or on its way there. */
  const flat = $derived(!isTurned());
  /** The side drawn on, or the one it would turn to if let go. */
  const marked = $derived(flat ? editor.side : space.catching);

  function hintOf(side: Side): string {
    if (why) return why;
    const other = opposite(side);
    return flat && side === editor.side
      ? `You draw on its ${side}. Press for its ${other} (⇧T)`
      : `Draw on its ${side}`;
  }

  let press: { x: number; y: number; from: View; out: boolean; dragged: boolean } | null = null;
  /** A drag that ended on an end is no press of it. */
  let dragged = false;

  function down(e: PointerEvent) {
    dragged = false;
    if (e.button !== 0 || why) return;
    press = { x: e.clientX, y: e.clientY, from: viewNow(), out: flat, dragged: false };
  }
  function move(e: PointerEvent) {
    if (!press) return;
    const [dx, dy] = [e.clientX - press.x, e.clientY - press.y];
    if (!press.dragged) {
      if (Math.hypot(dx, dy) < SLOP) return;
      press.dragged = true;
      try {
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
      } catch {
        /* a synthetic pointer: the drag still tracks, it just isn't captured */
      }
    }
    turnBy(dx, dy, press.from, press.out);
  }
  function up() {
    if (press?.dragged) letGo();
    dragged = !!press?.dragged;
    press = null;
  }
  function take(side: Side) {
    if (dragged) return;
    face(flat && side === editor.side ? opposite(side) : side);
  }
</script>

{#if inDepth()}
  <!-- Over the stage, whose presses draw. Inert while a turn or the perspective brush has it. -->
  <div
    class="axes"
    role="presentation"
    inert={turning.on || perspective.on}
    onpointerdown={(e) => e.stopPropagation()}
    ondblclick={(e) => e.stopPropagation()}
    oncontextmenu={(e) => (e.preventDefault(), e.stopPropagation())}
  >
    <div
      class="ends"
      role="group"
      aria-label="Draw it from"
      onpointerdown={down}
      onpointermove={move}
      onpointerup={up}
      onpointercancel={up}
    >
      <svg viewBox="-40 -40 80 80" aria-hidden="true">
        {#each ends.filter(({ side }) => SOLID.includes(side)) as { side, x, y } (side)}
          <path d={`M0 0L${x} ${y}`} />
        {/each}
      </svg>
      {#each ends as { side, x, y, near } (side)}
        <button
          class:solid={SOLID.includes(side)}
          class:on={side === marked}
          class:catching={!flat && side === marked}
          class:far={near < -0.1}
          aria-label={nameOf(side)}
          aria-pressed={flat && side === editor.side}
          title={hintOf(side)}
          disabled={!!why}
          style:transform={`translate(${x}px, ${y}px)`}
          style:z-index={Math.round(near * 10) + 11}
          onclick={() => take(side)}
        >
          {SOLID.includes(side) || side === marked ? nameOf(side)[0] : ""}
        </button>
      {/each}
    </div>
    <div class="foot">
      <span data-testid="side">{marked ? nameOf(marked) : "3D"}</span>
      <IconButton
        size="sm"
        ghost
        label="Look at it in 3D"
        hint={why ??
          (isTurned()
            ? `Back to drawing on its ${editor.side} (Esc)`
            : "Look at it in 3D: drag to turn it. Let go near a side, or press one, to draw there")}
        active={isTurned()}
        disabled={!!why}
        onclick={lookAtWhole}
      >
        <Rotate3d size={14} />
      </IconButton>
    </div>
  </div>
{/if}

<style>
  .axes {
    position: absolute;
    top: 0.5rem;
    right: 0.5rem;
    z-index: 2;
    display: grid;
    justify-items: center;
    padding: 0.2rem;
    border: 1px solid var(--halo-border);
    border-radius: 8px;
    background: color-mix(in srgb, var(--halo-bg-main) 86%, transparent);
    cursor: default;
  }
  .axes[inert] {
    opacity: 0.45;
  }
  .ends {
    position: relative;
    width: 80px;
    height: 80px;
    touch-action: none;
    cursor: move;
  }
  svg {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  path {
    stroke: var(--halo-text-light);
    stroke-width: 1.5;
    stroke-linecap: round;
  }
  .ends button {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 18px;
    height: 18px;
    margin: -9px;
    padding: 0;
    border: 1.5px solid var(--halo-text-light);
    border-radius: 50%;
    background: var(--halo-bg-main);
    color: var(--halo-text-main);
    font: 600 0.62rem/1 var(--halo-font-heading, inherit);
    cursor: pointer;
  }
  .ends button.solid {
    border-color: var(--halo-text-muted);
    background: var(--halo-text-muted);
    color: var(--halo-bg-main);
  }
  .ends button.far {
    opacity: 0.55;
  }
  .ends button:hover:not(:disabled) {
    border-color: var(--halo-accent);
    opacity: 1;
  }
  .ends button.on {
    border-color: var(--halo-accent);
    background: var(--halo-accent);
    color: #fff;
  }
  .ends button.catching {
    outline: 2px solid var(--halo-accent);
    outline-offset: 2px;
  }
  .ends button:focus-visible {
    outline: 2px solid var(--halo-accent);
    outline-offset: 1px;
  }
  .ends button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding-left: 0.35rem;
    color: var(--halo-text-muted);
    font-size: 0.72rem;
  }
</style>
