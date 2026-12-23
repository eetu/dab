<script lang="ts">
  // Mirror: which half to keep. The other is drawn over with its mirror image, so it says first
  // how much of what is drawn there goes.
  import { opposite, type Side } from "dab-core";

  import { editor, hasSelection, mirrored, mirrorFrom, mirrorSides } from "./editor.svelte";
  import { closeMirror, mirroring } from "./mirror.svelte";
  import Modal from "./Modal.svelte";
  import SegmentedControl from "./SegmentedControl.svelte";

  const NAMES: Record<Side, string> = {
    left: "Left",
    right: "Right",
    top: "Top",
    bottom: "Bottom",
    front: "Front",
    back: "Back",
  };

  let picked = $state(true);

  const sides = $derived(mirroring.open ? mirrorSides() : []);
  const from = $derived(sides.includes(mirroring.from) ? mirroring.from : sides[0]);
  const some = $derived(hasSelection());
  const does = $derived(from ? mirrored(from, some && picked) : null);

  function apply() {
    if (!does?.changed) return;
    mirrorFrom(from, some && picked);
    closeMirror();
  }
</script>

<Modal
  open={mirroring.open}
  title="Mirror"
  subject={editor.sprite.name}
  onclose={closeMirror}
  onconfirm={apply}
>
  {#if from}
    <div class="keep">
      <span>Keep</span>
      <SegmentedControl
        label="The half to keep"
        fill
        options={sides.map((id) => ({ id, label: NAMES[id] }))}
        value={from}
        onchange={(id) => (mirroring.from = id as Side)}
      />
    </div>
    {#if some}
      <label class="picked">
        <input type="checkbox" bind:checked={picked} />
        <span>Only what is selected</span>
      </label>
    {/if}
    <p class="note" aria-live="polite">
      {#if !does?.changed}
        The {opposite(from)} already matches.
      {:else}
        {does.changed} cells of the {opposite(from)} change{does.over
          ? `, ${does.over} of them drawn on now`
          : ""}.
      {/if}
    </p>
  {/if}

  {#snippet footer()}
    <span class="gap"></span>
    <button onclick={closeMirror}>Cancel</button>
    <button class="go" disabled={!does?.changed} onclick={apply}>
      {from ? `Draw over the ${opposite(from)}` : "Mirror"}
    </button>
  {/snippet}
</Modal>

<style>
  .keep {
    display: grid;
    gap: 0.2rem;
    min-width: 20rem;
    font-size: 0.72rem;
    color: var(--halo-text-muted);
  }
  .picked {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.8rem;
    color: var(--halo-text-muted);
  }
  .picked input {
    accent-color: var(--halo-accent);
  }
  .note {
    margin: 0;
    font-size: 0.72rem;
    line-height: 1.45;
    color: var(--halo-text-light);
    font-variant-numeric: tabular-nums;
  }
</style>
