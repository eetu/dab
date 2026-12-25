<script lang="ts">
  // Where the thing is mirrored, as a dashed line over the art: down the middle of the grid in hand
  // or across it. Its front and back are the slices, so mirroring those has no line on a slice.
  import { imagesNow, mirrorNode, nodeOrigin } from "./editor.svelte";
  import { editor } from "./editor.svelte";

  type Props = {
    /** The stage's box, in the sprite's coordinates. */
    box: { x: number; y: number; w: number; h: number };
  };
  let { box }: Props = $props();

  const images = $derived(imagesNow());
  const d = $derived.by(() => {
    const { w, h } = mirrorNode();
    const { x, y } = nodeOrigin(editor.path);
    const down = images.some(({ col }) => col) ? `M${x + w / 2} ${box.y}v${box.h}` : "";
    const across = images.some(({ row }) => row) ? `M${box.x} ${y + h / 2}h${box.w}` : "";
    return down + across;
  });
</script>

{#if d && !editor.playing}
  <svg
    viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
    preserveAspectRatio="none"
    data-testid="mirror-line"
  >
    <path class="halo" {d} />
    <path {d} />
  </svg>
{/if}

<style>
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  path {
    fill: none;
    stroke: var(--halo-accent);
    stroke-width: 1.5px;
    stroke-dasharray: 6 5;
    vector-effect: non-scaling-stroke;
  }
  /* Under the line a dark one, so it shows on light art and on orange. */
  .halo {
    stroke: rgba(0, 0, 0, 0.5);
    stroke-width: 3px;
    stroke-dasharray: none;
  }
</style>
