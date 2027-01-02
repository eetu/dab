<script lang="ts">
  // The document: what it is called, what it will be saved as, and how it is
  // being looked at. Size moved to the top bar, because a canvas size is a fact
  // about the document rather than a setting, and because the question it really
  // asks — which pixels — needs a picture to answer.
  import Info from "@lucide/svelte/icons/info";
  import { fileIn, folderOf } from "dab-core";

  import { activeRef, editor, gridName, rename, usedBy } from "./editor.svelte";
  import Panel from "./Panel.svelte";

  /** The part being looked at, when it borrows its pixels from another sprite. */
  const borrowed = $derived(activeRef());
  /** Follows the document when it is loaded or renamed from elsewhere (undo). */
  const name = $derived(editor.sprite.name);

  // The filename follows the sprite's name, and saving MOVES the file. The sheet
  // is globbed from the folder, so that is all a rename needs — unless the scene
  // asks for this sprite by name (SIGN_NAMES, CROWN_NAMES, "car", "spoke"), in
  // which case that constant has to follow. Say which, rather than leaving it to
  // be discovered as a hole in the picture.
  const willWrite = $derived(fileIn(folderOf(editor.file ?? ""), editor.sprite.name));
  const renamed = $derived(!!editor.file && editor.file !== willWrite);
  /** Sprites whose parts borrow this one by name. A rename moves one file and
   *  leaves every reference to the old name pointing at nothing. */
  const borrowers = $derived(usedBy(editor.file?.replace(/^.*\/|\.json$/g, "") ?? ""));
</script>

<!-- The head of the SUBJECT column: what you are working on, with its colours
     and its preview under it. `fixed`, because the document's name is the point
     of the column it heads. -->
<Panel id="sprite" title="Sprite" fixed>
  <label>
    <span>Name</span>
    <input
      value={name}
      spellcheck="false"
      onchange={(e) => rename((e.target as HTMLInputElement).value.trim())}
    />
  </label>
  <!-- ONE line, always rendered, details in the tooltip: this used to be a
       paragraph that appeared, vanished and re-wrapped as the selection moved
       through the tree, bouncing everything under it by a few lines each time.
       A panel must not change height because of what is selected. The grid
       toggle rides the same line — it is about looking, not editing, and the
       Subject column has three panels under this one. -->
  <div class="row">
    <p
      class="ctx"
      title={borrowed
        ? `Open ${borrowed.use} to change its pixels`
        : editor.path.length
          ? "The name above is the sprite's"
          : "Pick a part in the tree to draw on it"}
    >
      <Info size={11} />
      {#if borrowed}
        <span>draws <code>{borrowed.use}</code> — read-only here</span>
      {:else if gridName() !== editor.sprite.name}
        <span>editing <code>{gridName()}</code></span>
      {:else}
        <span>editing the sprite</span>
      {/if}
    </p>
    <label class="grid-toggle">
      <input type="checkbox" bind:checked={editor.grid} />
      <span>Grid</span>
    </label>
    <label class="grid-toggle" title="Repeat the sprite 3×3, to check a tile for seams">
      <input type="checkbox" bind:checked={editor.tile} />
      <span>Tile</span>
    </label>
  </div>
  {#if renamed}
    <p class="warn">
      Save moves <code>{editor.file}</code> → <code>{willWrite}</code>. Code that names this sprite
      needs the new name.
    </p>
    {#if borrowers.length}
      <p class="warn">
        {borrowers.length === 1 ? "1 sprite uses" : `${borrowers.length} sprites use`} this one as a part:
        {#each borrowers as b, i (b)}<code>{b}</code>{i < borrowers.length - 1 ? ", " : ""}{/each}.
        Until pointed at the new name, {borrowers.length === 1 ? "it draws" : "they draw"} nothing there.
      </p>
    {/if}
  {/if}
</Panel>

<style>
  label {
    display: grid;
    gap: 0.2rem;
    font-size: 0.8rem;
    color: var(--halo-text-muted);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
  }
  .row .ctx {
    flex: 1;
    min-width: 0;
  }
  .grid-toggle {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.78rem;
    color: var(--halo-text-muted);
    cursor: pointer;
  }
  input:not([type]) {
    background: var(--halo-bg-main);
    color: var(--halo-text-main);
    border: 1px solid var(--halo-border);
    border-radius: 4px;
    padding: 0.2rem 0.4rem;
    font: inherit;
  }
  /* Fixed at one line whatever is selected; the tooltip carries the paragraph. */
  .ctx {
    margin: 0;
    display: flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.7rem;
    color: var(--halo-text-light);
    white-space: nowrap;
    cursor: help;
  }
  .ctx span {
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }
  .warn {
    margin: 0;
    font-size: 0.7rem;
    line-height: 1.45;
    color: var(--halo-text-muted);
    border-left: 2px solid var(--halo-accent);
    padding-left: 0.4rem;
  }
  code {
    font-family: ui-monospace, monospace;
    font-size: 0.68rem;
    color: var(--halo-text-main);
  }
</style>
