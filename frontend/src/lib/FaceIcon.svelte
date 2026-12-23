<script lang="ts">
  // A cube with the side a cut is drawn from filled in: its front, its top or its right.
  import type { Way } from "dab-core";

  let { face }: { face: Way } = $props();

  const FACES: Record<Way, string> = {
    back: "M2 4.75 8 8v6.5l-6-3.25z",
    down: "M8 1.5l6 3.25L8 8 2 4.75z",
    left: "M8 8l6-3.25v6.5L8 14.5z",
  };
</script>

<svg width="14" height="14" viewBox="0 0 16 16" stroke="currentColor" aria-hidden="true">
  {#each Object.entries(FACES) as [way, d] (way)}
    <path {d} fill={way === face ? "currentColor" : "none"} stroke-linejoin="round" />
  {/each}
</svg>

<style>
  svg {
    display: block;
    flex: none;
  }
</style>
