<script lang="ts">
  // A box, the half of it before the cut taken away.
  let { size = 18 }: { size?: number } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d="M12 2.5v19L3.5 17V7z" />
  <path d="M12 2.5L20.5 7v10L12 21.5" stroke-dasharray="2 3.6" />
</svg>

<style>
  svg {
    display: block;
  }
</style>
