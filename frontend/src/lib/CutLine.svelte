<script lang="ts">
  // The slice the canvas is at, outlined on a sprite seen turned: the same in the canvas as in the 3D
  // panel, since there is one cut and both show it. Dragged, it goes to another slice, and the sprite is
  // cut open there. A part in hand stays in hand and in place.
  import { depthOf, isAbout } from "dab-core";
  import type { SVGAttributes } from "svelte/elements";

  import { editor, lookAtSlice, stageSlice } from "./editor.svelte";
  import { sectionNow, space, voxelsNow, wayNow } from "./space.svelte";
  import { viewport } from "./viewport.svelte";
  import { type Look, type Orbit, planeOf, stepOf, WHOLE } from "./voxels";

  type Props = Omit<SVGAttributes<SVGPolygonElement>, "scale"> & {
    orbit: Orbit;
    at?: Look["at"];
    scale: number;
    /** Not to be taken hold of, as it is on its way somewhere. */
    still?: boolean;
  };
  let { orbit, at = WHOLE.at, scale, still = false, ...rest }: Props = $props();

  const section = $derived(sectionNow());
  const points = $derived(
    section &&
      planeOf(voxelsNow(), orbit, at, section)
        .map((p) => p.map((c) => c * scale))
        .join(" "),
  );

  /** The least a slice is on the picture for its outline to follow the pointer, px; nearer to
   *  straight on, up and down move it, so many px a slice. */
  const LEAST = 2;
  const STRAIGHT = 8;
  /** The way the outline goes on the picture a slice further, px. */
  const step = $derived.by((): [number, number] => {
    const by = isAbout(editor.side) ? -scale : scale;
    const [x, y] = stepOf(orbit, wayNow()).map((c) => c * by);
    return Math.hypot(x, y) < LEAST ? [0, -STRAIGHT] : [x, y];
  });
  const CURSORS = ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"];
  const cursor = $derived(
    CURSORS[Math.round(Math.atan2(step[1], step[0]) / (Math.PI / 4) + 4) % 4],
  );

  let sliding = $state.raw<{ x: number; y: number; n: number; by: [number, number] } | null>(null);
  function slide(e: PointerEvent) {
    if (e.button !== 0 || viewport.hand) return;
    e.stopPropagation();
    sliding = { x: e.clientX, y: e.clientY, n: stageSlice(), by: step };
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {
      /* a synthetic pointer: the drag still tracks, it just isn't captured */
    }
  }
  function slideOn(e: PointerEvent) {
    if (!sliding) return;
    const { x, y, n, by } = sliding;
    const gone = (e.clientX - x) * by[0] + (e.clientY - y) * by[1];
    const to = Math.round(n + gone / (by[0] ** 2 + by[1] ** 2));
    const slice = Math.max(0, Math.min(depthOf(editor.sprite) - 1, to));
    if (slice === stageSlice()) return;
    lookAtSlice(slice);
    space.cut = true;
  }
  const slideEnd = () => (sliding = null);
</script>

{#if points}
  <polygon class="slice" class:cut={space.cut} class:sliding {points} data-testid="slice-plane" />
  {#if !still && depthOf(editor.sprite) > 1}
    <!-- Wide enough to take hold of; < and > do the same from the keyboard. -->
    <polygon
      {...rest}
      class="hold"
      role="presentation"
      {points}
      data-testid="slice-hold"
      style:cursor
      onpointerdown={slide}
      onpointermove={slideOn}
      onpointerup={slideEnd}
      onpointercancel={slideEnd}
    >
      <title>Drag to cut the sprite at another slice</title>
    </polygon>
  {/if}
{/if}

<style>
  polygon {
    stroke-width: 1.5px;
    stroke-linejoin: round;
  }
  .slice {
    fill: rgb(var(--aid) / 0.08);
    stroke: rgb(var(--aid) / 0.9);
  }
  /* What is cut is drawn on, and keeps its own colours. */
  .slice.cut {
    fill: none;
  }
  .slice:has(+ .hold:hover),
  .slice.sliding {
    stroke-width: 2.5px;
  }
  .hold {
    pointer-events: stroke;
    fill: none;
    stroke: transparent;
    stroke-width: 14px;
    touch-action: none;
  }
</style>
