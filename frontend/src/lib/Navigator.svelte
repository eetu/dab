<script lang="ts">
  // NAVIGATE — the left region, answering "what exists?", as ONE tree.
  //
  // The folder's files, those in folders of its own under their headings, and
  // under the open one what it is made of: its levels and its parts, where they
  // live — a part is inside its file. This used to be
  // two tabs, Parts and Folder, and a person had to hold in their head that the
  // tree on one tab belonged to the row lit on the other. Godot and Unity keep
  // the file browser and the scene tree apart because a scene is assembled from
  // many files; a sprite is one file, so here the two are one list.
  //
  // Exactly one file is unfolded, and it is the open one. Peeking into a closed
  // sprite would show rows that look drawable and are not — the split again,
  // inside one list — so a closed file is a row you open, and that is all.
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Plus from "@lucide/svelte/icons/plus";
  import Search from "@lucide/svelte/icons/search";
  import X from "@lucide/svelte/icons/x";
  import { folderOf } from "dab-core";
  import { tick, untrack } from "svelte";

  import { type Draft, drafts, openId } from "./drafts.svelte";
  import { addPart, editor, selectNode, usedBy } from "./editor.svelte";
  import type { Entry, Folder } from "./files";
  import IconButton from "./IconButton.svelte";
  import { type MenuItem, openMenu } from "./menu.svelte";
  import { panels, setFolders } from "./panels.svelte";
  import Parts from "./Parts.svelte";
  import Thumbnail from "./Thumbnail.svelte";

  type Props = {
    entries: Entry[];
    problems: { file: string; errors: string[] }[];
    folder: Folder | null;
    canWrite: boolean;
    onopen: (entry: Entry) => void;
    onrename: (entry: Entry) => void;
    /** Ask which folder to put a file in. */
    onmove?: (entry: Entry) => void;
    onduplicate: (entry: Entry) => void;
    ondelete: (entry: Entry) => void;
    onforget?: () => void;
    ondetach?: (path: string[]) => void;
    onopensprite?: (name: string) => void;
    /** Ask for a new sprite: its name and size, and that it goes in folder `into` if given. */
    onnew?: (into?: string) => void;
    /** Open a draft, a sprite made here and never saved; throw one away. */
    onopendraft?: (id: string) => void;
    ondiscarddraft?: (id: string) => void;
  };

  let {
    entries,
    problems,
    folder,
    canWrite,
    onopen,
    onrename,
    onmove,
    onduplicate,
    ondelete,
    onforget,
    ondetach,
    onopensprite,
    onnew,
    onopendraft,
    ondiscarddraft,
  }: Props = $props();

  /** The open document is in the folder or a draft — or it is the example or a dropped file,
   *  and stands above the files as the one thing not yet among them. */
  const openInFolder = $derived(entries.some((e) => e.file === editor.file));
  const draftOpen = $derived(openId());
  const openListed = $derived(openInFolder || !!draftOpen);

  let filter = $state("");
  /** Worth a filter somewhere around the point the list stops being scannable. */
  const FILTERABLE = 8;
  // The open sprite stays whatever the filter says: it is what you are drawing.
  const shown = $derived.by(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.file === editor.file || `${folderOf(e.file)}/${e.sprite.name}`.toLowerCase().includes(q),
    );
  });
  /** What is shown, by the folder it is in: the top one's files, then each of its folders. */
  const groups = $derived.by(() => {
    const by: Record<string, Entry[]> = {};
    for (const e of shown) (by[folderOf(e.file)] ??= []).push(e);
    return Object.entries(by).sort(([a], [b]) => a.localeCompare(b));
  });

  /** A folder's place in what is remembered to be open: two projects can both have `cars`. */
  const placeOf = (at: string) =>
    `${folder?.kind === "served" ? folder.id : (folder?.name ?? "")}/${at}`;
  /** What the filter finds shows wherever it is. */
  const filtering = $derived(!!filter.trim());
  const isOpen = (at: string) => filtering || !!panels.folders[placeOf(at)];

  function folderMenu(e: MouseEvent, at: string) {
    const all = groups.flatMap(([g]) => (g ? [placeOf(g)] : []));
    openMenu(e, at, [
      { label: "Add a sprite…", disabled: !onnew, run: () => onnew?.(at) },
      { kind: "separator" },
      { label: "Unfold all folders", run: () => setFolders(all, true) },
      { label: "Fold all folders", run: () => setFolders(all, false) },
    ]);
  }
  const shownDrafts = $derived.by(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return drafts.list;
    return drafts.list.filter((d) => d.id === draftOpen || d.sprite.name.toLowerCase().includes(q));
  });

  /** A closed draft's verbs: it has no file to rename or delete, only to open or throw away. */
  function draftMenu(e: MouseEvent, d: Draft) {
    openMenu(e, `${d.sprite.name} — not saved`, [
      { label: "Open", run: () => onopendraft?.(d.id) },
      { kind: "separator" },
      {
        label: "Discard",
        hint: d.changed ? "asks first" : "nothing drawn yet",
        danger: true,
        run: () => ondiscarddraft?.(d.id),
      },
    ]);
  }

  /** A closed file's verbs. Writes need a writable folder; without one they
   *  grey with the reason rather than vanish. The open file's verbs are its
   *  node's, on its own row. */
  function fileMenu(e: MouseEvent, entry: Entry) {
    const cantWrite = !folder
      ? "open a folder first"
      : !canWrite
        ? "this browser cannot write"
        : null;
    const borrowers = usedBy(entry.sprite.name);
    const items: MenuItem[] = [
      { label: "Open", run: () => onopen(entry) },
      { kind: "separator" },
      {
        label: "Rename…",
        hint: cantWrite ?? undefined,
        disabled: !!cantWrite,
        run: () => onrename(entry),
      },
      {
        label: "Move to folder…",
        hint: cantWrite ?? (folderOf(entry.file) || undefined),
        disabled: !!cantWrite || !onmove,
        run: () => onmove?.(entry),
      },
      {
        label: "Duplicate",
        hint: cantWrite ?? undefined,
        disabled: !!cantWrite,
        run: () => onduplicate(entry),
      },
      {
        label: "Add as part",
        hint:
          entry.sprite.name === editor.sprite.name
            ? "a sprite cannot borrow itself"
            : `of ${editor.sprite.name}`,
        disabled: entry.sprite.name === editor.sprite.name,
        run: () => {
          const name = addPart({ use: entry.sprite.name });
          if (name) selectNode([name]);
        },
      },
      { kind: "separator" },
      {
        label: "Delete",
        hint: borrowers.length
          ? `${borrowers.join(", ")} draw${borrowers.length === 1 ? "s" : ""} it`
          : (cantWrite ?? undefined),
        disabled: !!cantWrite,
        danger: true,
        run: () => ondelete(entry),
      },
    ];
    openMenu(e, entry.file, items);
  }

  // Opening a sprite unfolds it where it sits in the list, and the folder it is
  // in, which in a long list can be below the fold — so it is brought into view.
  let body = $state<HTMLElement>();
  $effect(() => {
    const at = folderOf(editor.file ?? "");
    const place = placeOf(at);
    if (at && openInFolder) untrack(() => setFolders([place], true));
    void tick().then(() => {
      const open = body?.querySelector<HTMLElement>(".open");
      // One with more inside than there is room for shows from its own row down.
      const tall = open && body && open.offsetHeight > body.clientHeight;
      open?.scrollIntoView({ block: tall ? "start" : "nearest" });
    });
  });

  const meta = (e: Entry) =>
    `${e.sprite.w}×${e.sprite.h}${e.sprite.frames.length > 1 ? ` ·${e.sprite.frames.length}f` : ""}${
      e.sprite.parts?.length ? ` ·${e.sprite.parts.length}p` : ""
    }`;
</script>

{#snippet files(list: Entry[])}
  <ul class="files">
    {#each list as e (e.file)}
      {#if e.file === editor.file}
        <li class="open">
          <Parts
            {ondetach}
            {onopensprite}
            onmove={onmove && folder && canWrite ? () => onmove(e) : undefined}
          />
        </li>
      {:else}
        <li class="file" oncontextmenu={(ev) => fileMenu(ev, e)}>
          <button onclick={() => onopen(e)} title={`Open ${e.file}`}>
            <!-- Closed, so it points right; opening unfolds it in place. -->
            <span class="twist" aria-hidden="true">
              {#if (e.sprite.parts?.length ?? 0) + (e.sprite.levels?.length ?? 0)}
                <ChevronRight size={12} />
              {/if}
            </span>
            <span class="shot">
              <Thumbnail node={e.sprite} frame={0} whole height="1.4rem" />
            </span>
            <span class="name">{e.sprite.name}</span>
            <small>{meta(e)}</small>
          </button>
        </li>
      {/if}
    {/each}
  </ul>
{/snippet}

<aside class="nav">
  <!-- The heading names the folder and says how much is in it; what belongs to
       the panel rather than to a row sits at the end of the same line. -->
  <div class="head">
    <span class="title" title={folder ? `The folder ${folder.name}` : undefined}>
      {folder?.name ?? "Sprite"}
    </span>
    {#if folder}<span class="count">{entries.length}</span>{/if}
    <div class="acts">
      {#if onnew}
        <IconButton size="sm" label="Add a sprite" onclick={() => onnew()}>
          <Plus size={13} />
        </IconButton>
      {/if}
      {#if folder && onforget}
        <IconButton
          size="sm"
          ghost
          label="Forget this folder"
          hint={`Forget ${folder.name}; its files stay`}
          onclick={onforget}
        >
          <X size={12} />
        </IconButton>
      {/if}
    </div>
  </div>

  <!-- The body scrolls; the heading stays put. -->
  <div class="body" bind:this={body}>
    {#if !folder}
      <p class="note">
        {#if canWrite}
          Open a folder of sprites to edit them in place.
        {:else}
          This browser cannot write files: drop a <code>.json</code> to open it, and Save downloads. Chrome
          and Edge edit in place.
        {/if}
      </p>
    {/if}

    {#if entries.length > FILTERABLE}
      <label class="find">
        <Search size={12} />
        <input
          bind:value={filter}
          placeholder="Filter"
          spellcheck="false"
          aria-label="Filter sprites"
        />
        {#if filter}
          <IconButton size="sm" ghost label="Clear the filter" onclick={() => (filter = "")}>
            <X size={12} />
          </IconButton>
        {/if}
      </label>
    {/if}

    {#if !openListed}
      <div class="open">
        <Parts {ondetach} {onopensprite} />
      </div>
    {/if}

    <!-- Sprites made here and never saved, above the folder's: the open one unfolded, the rest
         rows that open where they were left. The dot is unsaved work, as on the open row. -->
    {#if shownDrafts.length}
      <ul class="files" aria-label="Drafts">
        {#each shownDrafts as d (d.id)}
          {#if d.id === draftOpen}
            <li class="open">
              <Parts {ondetach} {onopensprite} ondiscard={() => ondiscarddraft?.(d.id)} />
            </li>
          {:else}
            <li class="file" oncontextmenu={(ev) => draftMenu(ev, d)}>
              <button
                onclick={() => onopendraft?.(d.id)}
                title={`Open ${d.sprite.name} — not saved yet`}
              >
                <span class="twist" aria-hidden="true"></span>
                <span class="shot">
                  <Thumbnail node={d.sprite} frame={0} whole height="1.4rem" />
                </span>
                <span class="name">{d.sprite.name}</span>
                {#if d.changed}<span class="dirty" title="Unsaved changes">•</span>{/if}
                <small>draft</small>
              </button>
            </li>
          {/if}
        {/each}
      </ul>
    {/if}

    {#each groups as [at, list] (at)}
      {#if !at}
        {@render files(list)}
      {:else}
        {const open = $derived(isOpen(at))}
        <section>
          <button
            class="folder"
            aria-expanded={open}
            aria-disabled={filtering}
            title={filtering ? "Unfolded by the filter" : open ? `Fold ${at}` : `Unfold ${at}`}
            onclick={() => filtering || setFolders([placeOf(at)], !open)}
            oncontextmenu={(ev) => folderMenu(ev, at)}
          >
            <span class="twist" aria-hidden="true">
              {#if open}<ChevronDown size={12} />{:else}<ChevronRight size={12} />{/if}
            </span>
            <span class="name">{at}</span>
            <!-- Folded away with the sprite you are drawing in it. -->
            {#if !open && list.some((e) => e.file === editor.file)}
              <span class="holds">{editor.sprite.name}</span>
            {/if}
            <small>{list.length}</small>
          </button>
          {#if open}<div class="within">{@render files(list)}</div>{/if}
        </section>
      {/if}
    {/each}

    {#if filter && shown.length <= (openInFolder ? 1 : 0)}
      <p class="note">Nothing else matches <code>{filter}</code>.</p>
    {/if}

    {#each problems as p (p.file)}
      <p class="bad">{p.file}: {p.errors[0]}</p>
    {/each}
  </div>
</aside>

<style>
  .nav {
    display: flex;
    flex-direction: column;
    /* A grid item has to be allowed to be shorter than its contents before the
       body below can scroll instead of growing the whole app. */
    min-height: 0;
    background: var(--halo-bg-light);
    color: var(--halo-text-main);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex: none;
    min-height: 2rem;
    padding: 0 0.25rem 0 0.6rem;
    border-bottom: 1px solid var(--halo-border);
  }
  .title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--halo-text-muted);
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  .count {
    font-size: 0.68rem;
    color: var(--halo-text-light);
    font-variant-numeric: tabular-nums;
  }
  .acts {
    display: flex;
    align-items: center;
    gap: 0.2rem;
    margin-left: auto;
  }
  .body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--halo-border) transparent;
    display: grid;
    gap: 0.4rem;
    align-content: start;
    padding: 0.5rem 0.6rem;
  }
  .files {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.1rem;
  }
  /* The open sprite and everything in it, set apart as one block — the ground
     says "these rows belong together", the accent on its row says which one
     you are drawing. Only when there IS more than its row, and drawn rather
     than laid out: opening a sprite with nothing inside must not move the
     list by a pixel, or the jump reads as something having unfolded. */
  .open {
    border-radius: 5px;
  }
  .open:has(:global(li + li)) {
    background: var(--halo-bg-main);
    box-shadow: 0 0 0 1px var(--halo-border);
  }
  .file button {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    width: 100%;
    min-height: 1.6rem;
    padding: 0.1rem 0.25rem;
    background: none;
    border: 1px solid transparent;
    border-radius: 4px;
    color: var(--halo-text-main);
    font: inherit;
    font-size: 0.78rem;
    text-align: left;
    cursor: pointer;
  }
  .file button:hover {
    border-color: var(--halo-border);
    background: var(--halo-bg-main);
  }
  /* A folder's heading stays in sight while its files scroll under it. */
  .folder {
    position: sticky;
    top: -0.5rem;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 0.3rem;
    width: 100%;
    min-height: 1.6rem;
    padding: 0.1rem 0.25rem;
    background: var(--halo-bg-light);
    border: 0;
    color: var(--halo-text-muted);
    font: inherit;
    font-size: 0.75rem;
    font-weight: 600;
    text-align: left;
    cursor: pointer;
  }
  .folder:hover:not([aria-disabled="true"]) {
    color: var(--halo-text-main);
  }
  .folder[aria-disabled="true"] {
    cursor: default;
  }
  .holds {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--halo-accent-ink, var(--halo-accent));
    font-weight: 400;
  }
  .within {
    margin-left: 0.6rem;
  }
  .within .open {
    scroll-margin-top: 1.7rem;
  }
  /* Unsaved work: the accent dot the open sprite's row carries too. */
  .dirty {
    color: var(--halo-accent);
    font-weight: 700;
  }
  /* The disclosure column the open sprite's row has, so every picture lines up. */
  .twist {
    flex: none;
    width: 0.8rem;
    display: grid;
    place-items: center;
    color: var(--halo-text-light);
  }
  /* The same picture box a part row has: a file is identified by looking at it
     too, and one box shape down the column reads as one list. */
  .shot {
    flex: none;
    width: 1.9rem;
    height: 1.5rem;
    display: grid;
    place-items: center;
    padding: 1px;
    border-radius: 3px;
    background: var(--ground);
    box-shadow: 0 0 0 1px var(--halo-border);
    overflow: hidden;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  small {
    color: var(--halo-text-light);
    font-size: 0.68rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .find {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0 0.35rem;
    border: 1px solid var(--halo-border);
    border-radius: 4px;
    background: var(--halo-bg-main);
    color: var(--halo-text-light);
  }
  .find input {
    flex: 1;
    min-width: 0;
    background: none;
    border: 0;
    padding: 0.25rem 0;
    color: var(--halo-text-main);
    font: inherit;
    font-size: 0.78rem;
  }
  .find input:focus-visible {
    outline: none;
  }
  .note {
    margin: 0;
    font-size: 0.72rem;
    line-height: 1.45;
    color: var(--halo-text-light);
  }
  .bad {
    -webkit-user-select: text;
    user-select: text;
    margin: 0;
    font-size: 0.7rem;
    line-height: 1.4;
    color: var(--halo-error);
  }
  code {
    font-family: ui-monospace, monospace;
    font-size: 0.68rem;
    color: var(--halo-text-muted);
  }
</style>
