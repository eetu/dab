<script lang="ts">
  // The dashed box of Select, going back through the thing.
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
  <path d="M3 8l5-5h13v13l-5 5" />
  <path d="M16 8l5-5" />
  <path
    d="M3 8h1.5M8.5 8h2M14.5 8H16v1.5M16 13.5v2M16 19.5V21h-1.5M10.5 21h-2M4.5 21H3v-1.5M3 15.5v-2"
  />
</svg>

<style>
  svg {
    display: block;
  }
</style>
