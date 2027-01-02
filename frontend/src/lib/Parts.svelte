<script lang="ts">
  // The open sprite unfolded in the Navigate tree: its own row, its levels,
  // and what it is made of — which of it you are drawing.
  //
  // The layers panel by another name, except that nothing here composites — each
  // row is a separate grid at an offset, with its own frames and its own state.
  // Which is why every row carries a frame picker: a door can be open while the
  // body is dented, and that is the whole reason parts exist.
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Eye from "@lucide/svelte/icons/eye";
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import FlipHorizontal from "@lucide/svelte/icons/flip-horizontal";
  import Layers from "@lucide/svelte/icons/layers";
  import {
    type Flip,
    folderOf,
    isPartRef,
    levelOf,
    levelPath,
    type Part,
    type Side,
    sliceBody,
    type SpriteBody,
  } from "dab-core";

  import { ask } from "./dialog.svelte";
  import {
    addLayer,
    asFiled,
    ASIDE,
    cutFileFrom,
    directionOf,
    editor,
    flipNode,
    frameOf,
    inDepth,
    layerCount,
    layerEnds,
    layerNow,
    layerPath,
    moveLayer,
    onSlices,
    pathKey,
    pickAllParts,
    pickLayer,
    pickNode,
    placePart,
    removeLayer,
    removeLevel,
    rename,
    renameLayer,
    renameLevel,
    resolvePart,
    selectAll,
    selectNode,
    setPartBehind,
    setPartFlip,
    sliceWord,
    stackSlices,
    stagePath,
    turning,
    unstackable,
    unturnable,
  } from "./editor.svelte";
  import IconButton from "./IconButton.svelte";
  import { landing } from "./landing";
  import { type MenuItem, openMenu } from "./menu.svelte";
  import { openMirror } from "./mirror.svelte";
  import { openLevelDialog } from "./newlevel.svelte";
  import { panels, toggleFold } from "./panels.svelte";
  import { openPartDialog } from "./partdialog.svelte";
  import { partItems } from "./partmenu.svelte";
  import { openResize } from "./resize.svelte";
  import { face } from "./space.svelte";
  import Thumbnail from "./Thumbnail.svelte";

  type Props = {
    /** Writing a file is App's job — it holds the folder handle. */
    ondetach?: (path: string[]) => void;
    /** So is opening one: it owns the folder listing and the dirty guard. */
    onopensprite?: (name: string) => void;
    /** Given, the sprite is a file of the folder, and this asks which of its folders to put it in. */
    onmove?: () => void;
    /** Given, the sprite is a draft (never saved), and this throws it away. */
    ondiscard?: () => void;
  };

  let { ondetach, onopensprite, onmove, ondiscard }: Props = $props();

  type Row = { path: string[]; part: Part | null; node: SpriteBody | null; depth: number };

  /** The tree, flattened, in draw order. A `use` part is a leaf: its own parts
   *  are not expanded, so what is listed is what is drawn. */
  const rows = $derived.by(() => {
    const out: Row[] = [{ path: [], part: null, node: editor.sprite, depth: 0 }];
    const walk = (n: SpriteBody, path: string[], depth: number) => {
      for (const p of n.parts ?? []) {
        const sub = [...path, p.name];
        const node = isPartRef(p) ? resolvePart(p.use) : p;
        out.push({ path: sub, part: p, node, depth });
        if (!isPartRef(p)) walk(p, sub, depth + 1);
      }
    };
    walk(editor.sprite, [], 1);
    return out;
  });

  const active = $derived(pathKey(editor.path));

  /** The ways a part can be mirrored, which a click goes through: in depth, front for back too. */
  const flips = $derived<(Flip | null)[]>([
    ...([null, "h", "v", "hv"] as const),
    ...(inDepth() ? (["d", "hd", "vd", "hvd"] as const) : []),
  ]);
  const SWAPPED = { h: "left for right", v: "top for bottom", d: "front for back" };
  const mirroredBy = (flip: Flip) =>
    `Mirrored ${[...flip].map((k) => SWAPPED[k as keyof typeof SWAPPED]).join(", ")}`;

  /** What a row's picker says: a frame, follow, an animation it plays, or ""
   *  — auto, which plays the animation being played if the part has it. */
  const shownOf = (path: string[]) => editor.shown[pathKey(path)] ?? "";

  /** The frame a row's picture shows — the one it is drawn at on the canvas. */
  const shownFrame = (row: Row) => (row.node ? frameOf(row.path, row.node) : 0);

  function setShown(path: string[], value: string) {
    const key = pathKey(path);
    if (value === "") delete editor.shown[key];
    else if (value === "follow" || value.startsWith("play:")) {
      editor.shown[key] = value as "follow" | `play:${string}`;
    } else editor.shown[key] = Number(value);
  }

  /** The sprite's own verbs. The root used to be the one row with NO menu —
   *  excluded by two separate guards — which made the thing you are drawing the
   *  only thing you could not act on. */
  function rootItems(e: MouseEvent): MenuItem[] {
    /** With a part or a level in hand, the sprite is taken up first: it is the one the row names. */
    const onSprite = (run: () => unknown) => () => {
      if (editor.path.length && !onSlices()) selectNode([]);
      run();
    };
    const parted = !!editor.sprite.parts?.length;
    return [
      {
        label: "Rename…",
        run: async () => {
          const to = await ask({
            title: "Rename sprite",
            label: "Name",
            value: editor.sprite.name,
            note: "Save renames the file too.",
            confirm: "Rename",
          });
          if (to) rename(to.trim());
        },
      },
      ...(onmove
        ? [
            {
              label: "Move to folder…",
              hint: folderOf(editor.file ?? "") || undefined,
              run: onmove,
            } satisfies MenuItem,
          ]
        : []),
      {
        label: "Canvas size…",
        hint: `${editor.sprite.w}×${editor.sprite.h}`,
        run: onSprite(openResize),
      },
      { kind: "separator" },
      {
        label: "Flip horizontal",
        hint: parted ? "not with parts" : undefined,
        disabled: parted,
        run: onSprite(() => flipNode("h")),
      },
      {
        label: "Flip vertical",
        hint: parted ? "not with parts" : undefined,
        disabled: parted,
        run: onSprite(() => flipNode("v")),
      },
      { label: "Mirror…", run: onSprite(openMirror) },
      { kind: "separator" },
      {
        label: "Select all",
        run: onSprite(selectAll),
      },
      {
        label: "Select all parts",
        hint: rows.length > 1 ? `${rows.length - 1}` : "no parts yet",
        disabled: rows.length < 2,
        run: pickAllParts,
      },
      { label: "Add part…", run: onSprite(openPartDialog) },
      { label: "Add a size…", run: onSprite(openLevelDialog) },
      addedLast(),
      ...(inDepth() ? depthItems(e) : []),
      ...(ondiscard
        ? [
            { kind: "separator" as const },
            {
              label: "Discard",
              hint: editor.dirty ? "asks first" : "nothing drawn yet",
              danger: true,
              run: ondiscard,
            } satisfies MenuItem,
          ]
        : []),
    ];
  }

  const addedLast = (): MenuItem => ({
    label: "Add a layer",
    hint: `${ASIDE[editor.cut.side][1]}, a copy of ${inDepth() ? "the last" : "this"}`,
    run: () => addLayer(),
  });

  /** A sprite in depth: the view in hand said to be another side of it, which turns the thing and not a
   *  pixel; and the way its layers go, which leaves the thing as it is and changes every row of the
   *  file. Each in a menu of its own, as side by side the two read as one list. */
  function depthItems(e: MouseEvent): MenuItem[] {
    const why = unturnable();
    const fixed = unstackable();
    const sides: Side[] = ["front", "top", "right"];
    const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
    const view = () =>
      openMenu(
        e,
        "Set this view as the",
        sides.map((to) => ({
          label: capital(to),
          hint: to === editor.side ? "it is now" : "turns the sprite",
          disabled: to === editor.side,
          run: () => stackSlices(to),
        })),
      );
    const direction = () =>
      openMenu(
        e,
        "Layers go",
        sides.map((to) => ({
          label: capital(directionOf(to)),
          hint: to === editor.cut.side ? "now" : "the sprite looks the same",
          disabled: to === editor.cut.side,
          run: () => cutFileFrom(to),
        })),
      );
    return [
      { kind: "separator" },
      { label: "Set this view as…", hint: fixed ?? editor.side, disabled: !!fixed, run: view },
      {
        label: "Layer direction…",
        hint: why ?? directionOf(editor.cut.side),
        disabled: !!why,
        run: direction,
      },
    ];
  }

  /** A layer's verbs: what it is called, others beside it, where it goes, or not this one. */
  function layerItems(n: number): MenuItem[] {
    const name = nameOf(n);
    const [before, after] = ASIDE[editor.cut.side];
    const only = last < 1 ? "the only layer" : undefined;
    return [
      {
        label: "Rename…",
        run: async () => {
          const to = await ask({
            title: `Rename layer ${n}`,
            label: "Name",
            value: name ?? "",
            placeholder: "tread, sidewall…",
            note: "Only a label: a game reads the layer by its number.",
            confirm: "Rename",
          });
          if (to) renameLayer(n, to);
        },
      },
      {
        label: "Clear the name",
        hint: name ? undefined : "no name",
        disabled: !name,
        run: () => renameLayer(n, ""),
      },
      { kind: "separator" },
      { label: "Duplicate", run: () => addLayer(n) },
      { label: `Add an empty layer ${before}`, run: () => addLayer(n - 1, true) },
      { label: `Add an empty layer ${after}`, run: () => addLayer(n, true) },
      { kind: "separator" },
      { label: "Move up", disabled: !n, run: () => moveLayer(n, n - 1) },
      { label: "Move down", disabled: n === last, run: () => moveLayer(n, n + 1) },
      { kind: "separator" },
      {
        label: "Remove",
        hint: only,
        danger: true,
        disabled: !!only,
        run: () => removeLayer(n),
      },
    ];
  }

  /** A level's verbs: it is the subject at another size, which is all a person is told of it, so what it
   *  can be asked is what its name is, whether to keep it, and for another one. */
  function levelItems(name: string): MenuItem[] {
    return [
      {
        label: "Rename…",
        run: async () => {
          const to = await ask({
            title: "Rename size",
            label: "Name",
            value: name,
            note: "A game asks for this size by name.",
            confirm: "Rename",
          });
          if (to) renameLevel(name, to);
        },
      },
      { label: "Canvas size…", run: () => (selectNode(levelPath(name)), openResize()) },
      { label: "Add a size…", run: openLevelDialog },
      { kind: "separator" },
      { label: "Remove", danger: true, run: () => removeLevel(name) },
    ];
  }

  const levels = $derived(editor.sprite.levels ?? []);

  /** The layers have a row of their own to fold under: there can be dozens, and `<` and `>` go through
   *  them without the list. Folded, that row stands for the one in hand. */
  const LAYERS = "slices";
  const shut = $derived(!!panels.folded[LAYERS]);
  const last = $derived(layerCount() - 1);
  /** They are the file's own, the same from every side; from one that goes across them none is in hand. */
  const inHand = $derived(inDepth() ? layerNow() : null);
  const nameOf = (n: number) => {
    const { side, sprite, cut } = editor;
    if (side !== cut.side) return cut.names[n];
    return n ? sprite.slices?.[n - 1]?.name : sprite.front;
  };
  const headingOf = (n: number) => (nameOf(n) ? `${n} ${nameOf(n)}` : String(n));
  /** Each as the body it is drawn as, worked out only while they are in sight. */
  const layers = $derived.by((): SpriteBody[] => {
    if (folded || shut || !inDepth()) return [];
    const filed = asFiled();
    return [filed, ...(filed.slices ?? []).map((_, i) => sliceBody(filed, i + 1)!)];
  });
  const layersMenu = (e: MouseEvent) =>
    inHand !== null && shut
      ? openMenu(e, `Layer ${headingOf(inHand)}`, layerItems(inHand))
      : openMenu(e, "Layers", [addedLast()]);

  /** Draw on a layer, turning to the side the file has them from if this one goes across them. */
  function drawOnLayer(n: number) {
    if (!layerPath(n)) face(editor.cut.side);
    pickLayer(n);
  }

  // Put in another order by the platform's own drag and drop, as the frames are (`Frames.svelte`).
  let lifted = $state<number | null>(null);
  let over = $state<{ at: number; after: boolean } | null>(null);
  function dragOver(e: DragEvent, at: number) {
    if (lifted === null) return;
    e.preventDefault();
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    over = { at, after: e.clientY > box.top + box.height / 2 };
  }
  function drop(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (lifted !== null && over) moveLayer(lifted, landing(lifted, over.at, over.after));
    endDrag();
  }
  const endDrag = () => {
    lifted = null;
    over = null;
  };

  /** Whether the sprite's levels and parts are folded away under its row. Each
   *  sprite opens unfolded; clicking its row again folds them, the way a second
   *  click on a folder's row closes it. */
  let folded = $state(false);
  const inside = $derived(rows.length - 1 + levels.length + (inDepth() ? last + 1 : 0));
  /** The sprite itself is what is drawn on, on whichever layer. */
  const onSprite = $derived(!editor.path.length || onSlices());
  /** Its row is lit unless one of its layers' is, or the one they fold under. */
  const spriteLit = $derived(onSprite && (folded || inHand === null));
  /** Back to the sprite, where the canvas is. */
  const takeSprite = () => selectNode(levelOf(editor.path) === null ? stagePath() : []);
  // Never hide what the tools draw on: a part or a level selected some other
  // way — on the canvas, from a menu — unfolds the tree to show its row.
  $effect(() => {
    if (!onSprite) folded = false;
  });

  /** A click on a row draws on that node; on the sprite's own row, once it is
   *  already what you are drawing, or on its chevron, it folds and unfolds. */
  function pickRow(e: MouseEvent, row: Row) {
    if (e.shiftKey) return pickNode(row.path);
    const twist = (e.target as Element).closest(".twist");
    if (!row.path.length && inside && (twist || onSprite)) {
      folded = !folded;
      // Folding away the part being drawn puts you back on the sprite.
      if (folded && !onSprite) takeSprite();
      return;
    }
    if (row.path.length) selectNode(row.path);
    else takeSprite();
  }
</script>

<!-- Inert while a turn has the canvas: the sprite is its preview, and another row in hand would take
     that up. -->
<div class="tree" inert={turning.on}>
  <ul>
    {#each rows as row (pathKey(row.path))}
      {const key = $derived(pathKey(row.path))}
      {const ref = $derived(row.part && isPartRef(row.part))}
      {const missing = $derived(ref && !row.node)}
      {const picksFrame = $derived(!!row.node && row.node.frames.length > 1 && key !== active)}
      {#if !row.path.length || !folded}<li
          class={{
            on: row.path.length ? key === active : spriteLit,
            picked: key !== active && editor.picked.length > 1 && editor.picked.includes(key),
            borrowed: ref,
          }}
          style:--depth={row.depth}
          oncontextmenu={(e) =>
            openMenu(
              e,
              row.part ? row.path.join("/") : editor.sprite.name,
              row.part ? partItems(row.path, { onopensprite, ondetach }) : rootItems(e),
            )}
        >
          <button
            class="pick"
            onclick={(e) => pickRow(e, row)}
            aria-expanded={!row.path.length && inside ? !folded : undefined}
            title={ref
              ? `Draws ${(row.part as { use: string }).use} — pick it up with Move (V)`
              : !row.path.length && inside && onSprite
                ? folded
                  ? `Unfold ${editor.sprite.name} — ${inside} inside`
                  : `Fold ${editor.sprite.name}`
                : `Draw on ${key || "the sprite"}`}
          >
            <span class="twist" aria-hidden="true">
              {#if !row.path.length && inside}
                {#if folded}<ChevronRight size={12} />{:else}<ChevronDown size={12} />{/if}
              {/if}
            </span>
            <!-- You identify a layer by looking at it. The name is the label; the
               picture is what tells you which door this is. -->
            <span class={["shot", { borrowed: ref }]}>
              {#if row.node}
                <Thumbnail
                  node={row.path.length ? row.node : asFiled()}
                  frame={shownFrame(row)}
                  variant={editor.variant}
                  whole={row.path.length === 0}
                  height="1.4rem"
                />
              {/if}
            </span>
            <span class="name">{row.path.at(-1) ?? editor.sprite.name}</span>
            {#if !row.path.length && editor.dirty}<span class="dirty" title="Unsaved changes">
                •
              </span>{/if}
            {#if !row.path.length && levels.length}<span class="size">
                {editor.sprite.w}×{editor.sprite.h}
              </span>{/if}
            {#if !row.path.length && ondiscard}<span class="size" title="Never saved">
                draft
              </span>{/if}
            <!-- A frame picker leaves no room for the tag: the dashes round the picture and the tooltip
               say it then. -->
            {#if ref && !picksFrame}<span
                class="tag"
                title={`Borrowed from ${(row.part as { use: string }).use}`}
              >
                {(row.part as { use: string }).use}
              </span>{/if}
            {#if missing}<span class="bad" title="No sprite in this folder has that name">
                ?
              </span>{/if}
          </button>

          {#if picksFrame && row.node}
            <select
              class="frame"
              title="Frame or animation to show. Auto follows the sprite"
              value={String(shownOf(row.path))}
              onchange={(e) => setShown(row.path, (e.target as HTMLSelectElement).value)}
            >
              <option value="">auto</option>
              {#each row.node.frames as _, i (i)}<option value={String(i)}>{i + 1}</option>{/each}
              <option value="follow">↔</option>
              {#each Object.keys(row.node.animations ?? {}) as name (name)}
                <option value={`play:${name}`}>▶ {name}</option>
              {/each}
            </select>
          {/if}

          <!-- The GLYPH carries the state — an open eye is visible, a struck one
             is not — never `active`, whose accent means "this is on" everywhere
             else and lit up here when the part was HIDDEN: exactly backwards. -->
          <IconButton
            size="sm"
            ghost
            label={editor.hidden[key]
              ? `Show ${row.path.at(-1) ?? "the sprite"}`
              : `Hide ${row.path.at(-1) ?? "the sprite"}`}
            hint={row.path.length
              ? "Hide in the editor only"
              : "Hide the body, not the parts, in the editor only"}
            onclick={() => (editor.hidden[key] = !editor.hidden[key])}
          >
            {#if editor.hidden[key]}<EyeOff size={12} />{:else}<Eye size={12} />{/if}
          </IconButton>

          {#if row.part}
            <!-- The three toggles stay on the row because they are STATE: which
               side of the parent it draws on, whether it is mirrored, whether it
               is hidden. Those have to be readable without opening anything.
               Every verb — reorder, rename, duplicate, remove — is in the menu,
               where the list can grow without the row growing with it. -->
            <div class="acts">
              <IconButton
                size="sm"
                active={!!row.part.behind}
                label="Draw under the body"
                onclick={() => setPartBehind(row.path, !row.part!.behind)}
              >
                <Layers size={12} />
              </IconButton>
              <!-- Cycles every state the format has for it, and says which it is on: one
                 set elsewhere has to show here, or the first click would rewrite it. -->
              <IconButton
                size="sm"
                active={!!row.part.flip}
                label={row.part.flip ? mirroredBy(row.part.flip) : "Mirror this part"}
                hint={row.part.flip
                  ? `${mirroredBy(row.part.flip)}. Click for the next`
                  : undefined}
                onclick={() => {
                  const next = flips[(flips.indexOf(row.part!.flip ?? null) + 1) % flips.length];
                  setPartFlip(row.path, next);
                }}
              >
                <FlipHorizontal size={12} />
                {#if row.part.flip}<span class="fliptag">{row.part.flip}</span>{/if}
              </IconButton>
              <label class="xy">
                <span>x</span>
                <input
                  type="number"
                  value={row.part.x}
                  onchange={(e) =>
                    placePart(row.path, { x: Number((e.target as HTMLInputElement).value) || 0 })}
                />
              </label>
              <label class="xy">
                <span>y</span>
                <input
                  type="number"
                  value={row.part.y}
                  onchange={(e) =>
                    placePart(row.path, { y: Number((e.target as HTMLInputElement).value) || 0 })}
                />
              </label>
              {#if inDepth()}
                <label
                  class="xy"
                  title={`The ${sliceWord()} the part starts on (0 is the ${editor.side})`}
                >
                  <span>z</span>
                  <input
                    type="number"
                    value={row.part.z ?? 0}
                    onchange={(e) =>
                      placePart(row.path, {
                        z: Number((e.target as HTMLInputElement).value) || undefined,
                      })}
                  />
                </label>
              {/if}
              <IconButton
                size="sm"
                label={`Actions for ${row.path.at(-1)}`}
                onclick={(e) =>
                  openMenu(e, row.path.join("/"), partItems(row.path, { onopensprite, ondetach }))}
              >
                <Ellipsis size={13} />
              </IconButton>
            </div>
          {:else}
            <!-- The root's own trigger: the same items as right-clicking the row,
               because the two routes always agree. On the row itself: the open
               sprite is a file row in the tree, and a file row is one line. -->
            <div class="acts end">
              <IconButton
                size="sm"
                label={`Actions for ${editor.sprite.name}`}
                onclick={(e) => openMenu(e, editor.sprite.name, rootItems(e))}
              >
                <Ellipsis size={13} />
              </IconButton>
            </div>
          {/if}
        </li>{/if}
      {#if !row.path.length && !folded}
        <!-- The same subject at other sizes, first under the sprite: a level is
             not a piece of it but another drawing of all of it, so it comes
             before the pieces. Named the way a path names it. -->
        {#each levels as level (level.name)}
          {const path = $derived(levelPath(level.name))}
          <li
            class={{ on: pathKey(path) === active }}
            style:--depth={1}
            oncontextmenu={(e) => openMenu(e, `@${level.name}`, levelItems(level.name))}
          >
            <button
              class="pick"
              onclick={() => selectNode(path)}
              title={`Draw on the size ${level.name}`}
            >
              <span class="twist" aria-hidden="true"></span>
              <span class="shot">
                <Thumbnail
                  node={level}
                  frame={Math.min(editor.frame, level.frames.length - 1)}
                  variant={editor.variant}
                  height="1.4rem"
                />
              </span>
              <span class="name">@{level.name}</span>
              <span class="size">{level.w}×{level.h}</span>
            </button>
            <div class="acts end">
              <IconButton
                size="sm"
                label={`Actions for ${level.name}`}
                onclick={(e) => openMenu(e, `@${level.name}`, levelItems(level.name))}
              >
                <Ellipsis size={13} />
              </IconButton>
            </div>
          </li>
        {/each}
      {/if}
    {/each}
    {#if !folded && inDepth()}
      <!-- The subject in depth, after its parts, as there can be many. -->
      <li class={{ on: shut && inHand !== null }} style:--depth={1} oncontextmenu={layersMenu}>
        <button
          class="pick"
          aria-expanded={!shut}
          title={shut ? "Unfold the layers" : "Fold the layers"}
          onclick={() => toggleFold(LAYERS)}
        >
          <span class="twist" aria-hidden="true">
            {#if shut}<ChevronRight size={12} />{:else}<ChevronDown size={12} />{/if}
          </span>
          <span class="name">Layers</span>
          <span class="size">
            {shut && inHand !== null ? `${headingOf(inHand)} / ${last}` : last + 1}
          </span>
        </button>
        <div class="acts end">
          <IconButton
            size="sm"
            label={shut && inHand !== null
              ? `Actions for layer ${inHand}`
              : "Actions for the layers"}
            onclick={layersMenu}
          >
            <Ellipsis size={13} />
          </IconButton>
        </div>
      </li>
    {/if}
    <!-- Each a voxel further back than the one above it, by its place, as a path names it. -->
    {#each layers as layer, n (n)}
      {const called = $derived(nameOf(n))}
      {const end = $derived(n === 0 ? layerEnds()[0] : n === last ? layerEnds()[1] : "")}
      <li
        class={[
          "layer",
          {
            on: inHand === n,
            lifted: lifted === n,
            dropbefore: over?.at === n && !over.after,
            dropafter: over?.at === n && over.after,
          },
        ]}
        style:--depth={2}
        draggable={last > 0}
        ondragstart={(e) => {
          lifted = n;
          if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
        }}
        ondragover={(e) => dragOver(e, n)}
        ondragleave={() => (over?.at === n ? (over = null) : null)}
        ondrop={drop}
        ondragend={endDrag}
        oncontextmenu={(e) => openMenu(e, `Layer ${headingOf(n)}`, layerItems(n))}
      >
        <button
          class="pick"
          onclick={() => drawOnLayer(n)}
          title={`Draw on layer ${headingOf(n)}. Drag to reorder`}
        >
          <span class="twist" aria-hidden="true"></span>
          <span class="shot">
            <Thumbnail
              node={layer}
              frame={Math.min(editor.frame, layer.frames.length - 1)}
              variant={editor.variant}
              height="1.4rem"
            />
          </span>
          <span class="name">{called ?? `Layer ${n}`}</span>
          {#if called || end}<span class="size">{called ? n : ""} {end}</span>{/if}
        </button>
        <div class="acts end">
          <IconButton
            size="sm"
            label={`Actions for layer ${n}`}
            onclick={(e) => openMenu(e, `Layer ${headingOf(n)}`, layerItems(n))}
          >
            <Ellipsis size={13} />
          </IconButton>
        </div>
      </li>
    {/each}
  </ul>
</div>

<style>
  .tree {
    display: grid;
    gap: 0.4rem;
    align-content: start;
    min-width: 0;
  }
  .tree[inert] {
    opacity: 0.45;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.1rem;
  }
  li {
    display: grid;
    grid-template-columns: 1fr auto auto auto;
    align-items: center;
    /* Dense on purpose: a part row is three lines of controls, and a car's worth
       of them has to fit a laptop's column without it scrolling. */
    gap: 0.12rem;
    padding: 0.1rem 0.25rem 0.1rem calc(0.25rem + var(--depth) * 0.6rem);
    min-width: 0;
    border: 1px solid transparent;
    border-radius: 4px;
  }
  /* Only what stays unsaved: a sprite that saves itself has done so before this shows. */
  .dirty {
    color: var(--halo-accent);
    font-weight: 700;
    animation: shown 0s 1.2s backwards;
  }
  @keyframes shown {
    from {
      visibility: hidden;
    }
  }
  .size {
    font-size: 0.68rem;
    color: var(--halo-text-light);
    font-variant-numeric: tabular-nums;
  }
  /* Picked with the selected part: in the set the Move tool acts on, but not
     the one the tools draw on — the accent's border without its fill. */
  li.picked {
    border-color: var(--halo-accent);
  }
  li.on {
    border-color: var(--halo-accent);
    background: var(--halo-accent-soft);
  }
  /* Accent means selected; dashed means borrowed. Two things about a row, said
     two ways, so a selected borrowed part does not have to choose which of them
     to be — and it is the same dash its picture already carries. */
  li.borrowed {
    border-style: dashed;
  }
  /* The one being carried goes quiet, as the browser draws it under the cursor; the line is the edge
     the drop lands against. */
  li.lifted {
    opacity: 0.35;
  }
  li.dropbefore {
    box-shadow: 0 -2px 0 0 var(--halo-accent);
  }
  li.dropafter {
    box-shadow: 0 2px 0 0 var(--halo-accent);
  }
  li:has(.shot) .name {
    transition: opacity 0.1s;
  }
  /* Every identity row is the same height whatever controls it happens to
     carry. A frame picker only appears on a node with more than one frame, and
     letting it set the row height made the tree a ladder of different rungs. */
  li > * {
    min-height: 1.6rem;
  }
  .pick {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    background: none;
    border: 0;
    padding: 0;
    color: inherit;
    font: inherit;
    font-size: 0.78rem;
    cursor: pointer;
    min-width: 0;
    text-align: left;
  }
  /* The disclosure column, on every row so the pictures line up: a chevron
     on the sprite's own row when it has anything inside, a gap elsewhere. */
  .twist {
    flex: none;
    width: 0.8rem;
    display: grid;
    place-items: center;
    color: var(--halo-text-light);
  }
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
  /* Borrowed, not broken: a dashed edge says "this one lives elsewhere"
     without greying out the row, which read as disabled. */
  .shot.borrowed {
    box-shadow: 0 0 0 1px var(--halo-text-light);
    outline: 1px dashed var(--halo-text-light);
    outline-offset: 1px;
  }
  /* The name has the room first, and the tag what that leaves. */
  .name,
  .tag {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tag {
    flex: 1 1 0;
    min-width: 0;
    max-width: max-content;
    font-size: 0.62rem;
    padding: 0 0.25rem;
    border: 1px solid var(--halo-border);
    border-radius: 999px;
    color: var(--halo-text-light);
  }
  .bad {
    color: var(--halo-error);
    font-weight: 700;
  }
  /* One row: the three state toggles, the offset, and the menu. Everything a
     part can be TOLD to do lives behind the ⋯, so this stays one line.
     The offsets SHARE what is left rather than claiming a fixed width — six
     controls at their natural size overflow a 16rem rail, and a nested part
     indents on top of that, so the fields have to be the thing that gives. */
  .acts {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: 0.15rem;
    min-width: 0;
    min-height: 1.6rem;
  }
  /* A row whose only control is its ⋯ keeps it on its own line, at the end. */
  .acts.end {
    grid-column: 4;
    grid-row: 1;
  }
  .fliptag {
    position: absolute;
    right: 0;
    bottom: -0.1rem;
    font-size: 0.5rem;
    line-height: 1;
    color: var(--halo-accent);
    pointer-events: none;
  }
  .xy {
    display: flex;
    align-items: center;
    gap: 0.15rem;
    flex: 1 1 0;
    min-width: 0;
    font-size: 0.68rem;
    color: var(--halo-text-muted);
  }
  .xy input {
    width: 100%;
    min-width: 0;
    height: 1.25rem;
    /* The stepper arrows are half the width of a two-digit field and nobody
       clicks them at this size. */
    appearance: textfield;
  }
  .xy input::-webkit-outer-spin-button,
  .xy input::-webkit-inner-spin-button {
    appearance: none;
    margin: 0;
  }
  input,
  select {
    background: var(--halo-bg-main);
    color: var(--halo-text-main);
    border: 1px solid var(--halo-border);
    border-radius: 4px;
    padding: 0.1rem 0.25rem;
    font: inherit;
    font-size: 0.7rem;
  }
  .frame {
    grid-column: 2;
    /* "auto" has to fit, or the default reads as a typo. */
    width: 3.6rem;
    height: 1.6rem;
    padding: 0 0.15rem;
  }
  /* Always the last column, whether or not the one before it is there. */
  li > :global(button[aria-pressed]) {
    grid-column: 3;
  }
  button {
    display: grid;
    place-items: center;
    background: var(--halo-bg-main);
    color: var(--halo-text-main);
    border: 1px solid var(--halo-border);
    border-radius: 4px;
    cursor: pointer;
    min-width: 1.5rem;
    min-height: 1.4rem;
    padding: 0 0.2rem;
    font: inherit;
    font-size: 0.72rem;
  }
  button:disabled {
    opacity: 0.3;
    cursor: default;
  }
</style>
