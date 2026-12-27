<script lang="ts">
  // The folders there are, to press rather than type: a field alone would leave their names to be
  // remembered, and a browser's own suggestions leave out what does not match the text in it.
  type Props = {
    folders: readonly string[];
    /** What the top folder is called. */
    top: string;
    /** The one typed or pressed, "" for the top one. */
    value: string | null;
    onpick: (folder: string) => void;
  };
  let { folders, top, value, onpick }: Props = $props();
</script>

<div class="picks" role="group" aria-label="Folders">
  {#each ["", ...folders] as f (f)}
    <button type="button" aria-pressed={f === value} onclick={() => onpick(f)}>{f || top}</button>
  {/each}
</div>

<style>
  .picks {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    max-height: 9rem;
    overflow-y: auto;
  }
  button {
    background: var(--halo-bg-light);
    color: var(--halo-text-main);
    border: 1px solid var(--halo-border);
    border-radius: 4px;
    padding: 0.2rem 0.5rem;
    font: inherit;
    font-size: 0.75rem;
    cursor: pointer;
  }
  button:hover {
    border-color: var(--halo-text-light);
  }
  button[aria-pressed="true"] {
    border-color: var(--halo-accent);
    background: var(--halo-accent-soft);
  }
  button:focus-visible {
    outline: 2px solid var(--halo-accent);
    outline-offset: -1px;
  }
</style>
