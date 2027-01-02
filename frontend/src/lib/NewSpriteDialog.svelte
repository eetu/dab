<script lang="ts">
  // A new sprite: what it is called and how big it is.
  //
  // New used to be a button that took an unnamed 16×16 immediately, over
  // whatever you had open — the only route into a fresh document that did not
  // ask, and the only one that could throw away unsaved work without saying so.
  import { fileIn } from "dab-core";

  import { openDraft } from "./drafts.svelte";
  import { editor } from "./editor.svelte";
  import { folderTyped } from "./files";
  import FolderPicks from "./FolderPicks.svelte";
  import Modal from "./Modal.svelte";

  /** `oncreate` makes it: App keeps the list of drafts it joins. */
  type Props = {
    open: boolean;
    /** The folders there are to put it in, `top` what the one they are in is called, and the one it
     *  is asked for; null with none open. */
    folders: string[] | null;
    top: string;
    into: string;
    onclose: () => void;
    oncreate: (name: string, w: number, h: number, into: string) => void;
  };
  let { open, folders, top, into, onclose, oncreate }: Props = $props();

  let name = $state("untitled");
  let typed = $state("");
  let w = $state(16);
  let h = $state(16);

  $effect(() => {
    if (!open) return;
    name = "untitled";
    typed = into;
    w = 16;
    h = 16;
  });

  const folder = $derived(folderTyped(typed, folders ?? []));
  const ready = $derived(!!name.trim() && !name.includes("/") && folder !== null && w > 0 && h > 0);
  // A draft open is kept in the list, so only a file's unsaved changes are lost.
  const losing = $derived(editor.dirty && !openDraft());

  function create() {
    if (!ready) return;
    oncreate(name.trim(), w, h, folder ?? "");
    onclose();
  }
</script>

<Modal {open} title="New sprite" {onclose} onconfirm={create}>
  <div class="fields">
    <label class="field">
      <span>Name</span>
      <input bind:value={name} spellcheck="false" placeholder="car" />
    </label>
    <label class="field small">
      <span>Width</span>
      <input type="number" min="1" max="512" bind:value={w} />
    </label>
    <label class="field small">
      <span>Height</span>
      <input type="number" min="1" max="512" bind:value={h} />
    </label>
  </div>
  {#if folders}
    <label class="field">
      <span>Folder</span>
      <input bind:value={typed} spellcheck="false" placeholder={top} />
    </label>
    {#if folders.length}
      <FolderPicks {folders} {top} value={folder} onpick={(f) => (typed = f)} />
    {/if}
  {/if}

  <p class="note">
    Saved as <code>{fileIn(folder ?? "", name.trim() || "untitled")}</code> in the open folder. The size
    can change later.
  </p>

  {#if losing}
    <p class="warn">
      <strong>{editor.sprite.name}</strong> has unsaved changes. Creating a new sprite discards them.
    </p>
  {/if}

  {#snippet footer()}
    <span class="gap"></span>
    <button onclick={onclose}>Cancel</button>
    <button class={["go", { danger: losing }]} disabled={!ready} onclick={create}>
      {losing ? "Discard and create" : "Create"}
    </button>
  {/snippet}
</Modal>

<style>
  .fields {
    display: flex;
    gap: 0.5rem;
  }
  .field {
    display: grid;
    gap: 0.2rem;
    flex: 1;
    font-size: 0.72rem;
    color: var(--halo-text-muted);
  }
  .field.small {
    flex: 0 0 4.5rem;
  }
  input {
    box-sizing: border-box;
    width: 100%;
    background: var(--halo-bg-light);
    color: var(--halo-text-main);
    border: 1px solid var(--halo-border);
    border-radius: 4px;
    padding: 0.3rem 0.4rem;
    font: inherit;
    font-size: 0.82rem;
  }
  input:focus-visible {
    outline: 2px solid var(--halo-accent);
    outline-offset: -1px;
  }
  .note {
    margin: 0;
    font-size: 0.72rem;
    line-height: 1.45;
    color: var(--halo-text-light);
  }
  .warn {
    margin: 0;
    font-size: 0.74rem;
    line-height: 1.45;
    color: var(--halo-text-muted);
    border-left: 2px solid var(--halo-error);
    padding-left: 0.45rem;
  }
  code {
    font-family: ui-monospace, monospace;
    font-size: 0.7rem;
    color: var(--halo-text-main);
  }
  .gap {
    flex: 1;
  }
  button {
    background: var(--halo-bg-light);
    color: var(--halo-text-main);
    border: 1px solid var(--halo-border);
    border-radius: 4px;
    padding: 0.3rem 0.7rem;
    font: inherit;
    font-size: 0.78rem;
    cursor: pointer;
  }
  button:hover:not(:disabled) {
    border-color: var(--halo-text-light);
  }
  .go {
    border-color: var(--halo-accent);
    color: var(--halo-accent);
    background: var(--halo-accent-soft);
  }
  .go.danger {
    border-color: var(--halo-error);
    color: var(--halo-error);
    background: none;
  }
  button:disabled {
    opacity: 0.4;
    cursor: default;
  }
</style>
