<script lang="ts">
  // The palette: pick the ink, edit a colour, move a colour to a different
  // character, and drop one. Each swatch shows its character, because the
  // character is what ends up in the file and in the diff.
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Plus from "@lucide/svelte/icons/plus";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import {
    alphaOf,
    cellColour,
    COLOUR,
    type Cycle,
    cyclesOf,
    PALETTE_CHARS,
    readPaletteFile,
    TRANSPARENT,
    unusedChars,
    variantNames,
    writePaletteFile,
  } from "dab-core";
  import { tick } from "svelte";

  import ColourPicker from "./ColourPicker.svelte";
  import {
    activeNode,
    addColour,
    addCycle,
    addVariant,
    adoptFromBundle,
    allNodes,
    cellsOf,
    clashingChars,
    clearVariantColour,
    cycleShowing,
    duplicateVariant,
    editor,
    importColours,
    movePaletteChar,
    paletteElsewhere,
    pushColour,
    pushPalette,
    pushTargets,
    removeColour,
    removeCycle,
    removeUnusedColours,
    removeVariant,
    renameChar,
    renameCycle,
    renameVariant,
    reverseCycle,
    selectColour,
    setColour,
    setMaterial,
    setPlaying,
    setVariantColour,
  } from "./editor.svelte";
  import { downloadBytes } from "./files";
  import IconButton from "./IconButton.svelte";
  import { type MenuItem, openMenu } from "./menu.svelte";
  import Panel from "./Panel.svelte";

  // Every node keeps its own palette: a B on the body and a B on the door are
  // not the same colour, and inheriting would make a cell's colour depend on a
  // parent the consumer may not have.
  const node = $derived(activeNode());
  const entries = $derived(Object.entries(node.palette));
  const unused = $derived(new Set(unusedChars(node)));
  const variants = $derived(variantNames(node));
  // Palette files: Lospec's .hex and GIMP's .gpl, in and out. A palette is
  // the soul of this format, and before these every colour was typed by hand.
  let fileInput: HTMLInputElement | null = $state(null);

  async function readPalette(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (file) importColours(readPaletteFile(await file.text()), file.name);
  }

  function savePalette(format: "hex" | "gpl") {
    const name = editor.path.length ? editor.path.join("-") : editor.sprite.name;
    const text = writePaletteFile(node.palette, format, name);
    downloadBytes(`${name}.${format}`, new TextEncoder().encode(text), "text/plain");
  }

  /** A cycle is several variants in the file and one thing here: its phases are
   *  listed as a single row, where the first of them is declared. */
  const cycles = $derived(cyclesOf(node));
  const phaseOf = $derived(new Map(cycles.flatMap((c) => c.phases.map((p) => [p, c] as const))));
  type Row = { kind: "variant"; name: string } | { kind: "cycle"; cycle: Cycle };
  type Chip = {
    label: string;
    says: string;
    on: boolean;
    /** Its swatch, as CSS. */
    fill: string;
    show: () => void;
    menu: (e: MouseEvent) => void;
    rename?: (from: string, to: string) => void;
    phases?: number;
  };
  const rows = $derived(
    variants.flatMap((name): Row[] => {
      const c = phaseOf.get(name);
      if (!c) return [{ kind: "variant", name }];
      return name === c.phases[0] ? [{ kind: "cycle", cycle: c }] : [];
    }),
  );
  const showing = $derived(cycleShowing());
  /** The cycle on screen, when it is this node's — its phases are not edited
   *  by hand, so the per-colour editor gives way to what the cycle turns. */
  const showingHere = $derived(editor.variant ? (phaseOf.get(editor.variant) ?? null) : null);

  // A RUN of swatches: click one, shift-click another, and everything between
  // them in palette order is taken — the order a cycle turns them in, and the
  // order you arranged them in by dragging. The ink is the anchor, the way the
  // first click is in any list.
  let runTo = $state<string | null>(null);
  const run = $derived.by(() => {
    const chars = entries.map(([ch]) => ch);
    const a = chars.indexOf(editor.ink);
    const b = runTo ? chars.indexOf(runTo) : -1;
    if (a < 0 || b < 0 || a === b) return [];
    return chars.slice(Math.min(a, b), Math.max(a, b) + 1);
  });
  const inRun = $derived(new Set(run));

  function cycleRun() {
    if (addCycle(run)) runTo = null;
  }

  /** "Cycle these", or why not yet. On a swatch's own menu only when that swatch
   *  is in the run — offered on any other, it would cycle something you did not
   *  point at. */
  const cycleItem = (ch?: string): MenuItem =>
    run.length > 1 && (!ch || inRun.has(ch))
      ? { label: "Cycle these", hint: `${run.length} colours`, run: cycleRun }
      : { label: "Cycle a run", hint: "shift-click to take one", disabled: true, run: () => {} };

  /** Colours side by side, as hard stops: a chip's swatch. */
  const stripe = (colours: string[]) =>
    `linear-gradient(to right, ${colours
      .map((hex, i) => `${hex} ${(i / colours.length) * 100}% ${((i + 1) / colours.length) * 100}%`)
      .join(", ")})`;

  /** The characters some variant recolours, or all of them while none does: what tells one
   *  variant from another. */
  const recoloured = $derived.by(() => {
    const names = rows.flatMap((r) => (r.kind === "variant" ? [r.name] : []));
    const some = entries.filter(([ch, hex]) => names.some((v) => cellColour(node, ch, v) !== hex));
    return (some.length ? some : entries).map(([ch]) => ch);
  });
  /** More than this in a swatch is noise. */
  const STRIPES = 4;
  const lookOf = (variant: string | null) => {
    const colours = recoloured.map((ch) => cellColour(node, ch, variant) ?? "transparent");
    return stripe([...new Set(colours)].slice(0, STRIPES));
  };

  function cycleMenu(e: MouseEvent, c: Cycle) {
    const on = showing?.name === c.name;
    openMenu(e, c.name, [
      {
        label: on ? "Show the palette instead" : "Show it",
        run: () => (editor.variant = on ? null : c.phases[0]),
      },
      { label: "Rename…", run: () => (naming = c.name) },
      {
        label: "Play it",
        hint: "P",
        run: () => {
          editor.variant = c.phases[0];
          editor.playhead = 0;
          setPlaying(true);
        },
      },
      { label: "Reverse", hint: c.chars.join(" "), run: () => reverseCycle(c.name) },
      { kind: "separator" },
      {
        label: "Remove",
        hint: `${c.phases.length} variants`,
        danger: true,
        run: () => removeCycle(c.name),
      },
    ]);
  }

  /** Past this, the 69-character budget is close enough to say out loud. */
  const BUDGET_NOTE_AT = 50;

  // Colours travel between nodes by hand, not by inheritance — the file keeps
  // one palette per node, and the tool is what saves you retyping it. So: what
  // the bundle has that this node has not, what this node could send to the
  // rest, and where one character already means two colours.
  const shared = $derived(allNodes().length > 1);
  const elsewhere = $derived(shared ? paletteElsewhere() : []);
  const clashes = $derived(new Map(clashingChars().map((c) => [c.ch, c])));
  const sendable = $derived(
    shared ? new Map(entries.map(([ch]) => [ch, pushTargets(ch)])) : new Map<string, string[]>(),
  );
  const sendableAll = $derived([...sendable.values()].filter((t) => t.length).length);

  /** `variant`, `variant 2`, … — a name to rename rather than a prompt to fill. */
  function nextVariantName() {
    if (!variants.includes("variant")) return "variant";
    for (let i = 2; ; i++) if (!variants.includes(`variant ${i}`)) return `variant ${i}`;
  }

  /** The variant or cycle whose name is being typed. */
  let naming = $state<string | null>(null);

  /** Entered or left, the name is taken; Escape has let go of it before the field goes. */
  function nameTyped(from: string, e: Event, rename: (from: string, to: string) => void) {
    if (naming !== from) return;
    naming = null;
    rename(from, (e.target as HTMLInputElement).value);
  }

  function paletteMenu(e: MouseEvent) {
    openMenu(e, "No variant", [
      { label: "Show it", run: () => (editor.variant = null) },
      { label: "New variant", run: () => addVariant(nextVariantName()) },
    ]);
  }

  /** A variant row's verbs — the same set a palette swatch answers with, said
   *  about a colourway instead of a colour. */
  function variantMenu(e: MouseEvent, name: string) {
    openMenu(e, name, [
      {
        label: editor.variant === name ? "Show the palette instead" : "Show it",
        run: () => (editor.variant = editor.variant === name ? null : name),
      },
      { label: "Rename…", run: () => (naming = name) },
      { label: "Duplicate", run: () => duplicateVariant(name) },
      { kind: "separator" },
      { label: "Remove", danger: true, run: () => removeVariant(name) },
    ]);
  }

  /** The entry the detail strip is about: whatever the ink is set to. */
  const current = $derived(entries.find(([ch]) => ch === editor.ink) ?? null);

  /** Whether a colour is light enough that its character needs dark ink. Also
   *  true of a very see-through one, which sits on the pale checker. */
  function light(hex: string): boolean {
    const n = parseInt(hex.slice(1, 7), 16) || 0;
    const l = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
    return alphaOf(hex) < 110 || l > 140;
  }

  let renaming = $state<string | null>(null);
  /** Whether a native colour input is mid-sweep — see the variant rows. */
  let sweep = false;
  /** The character being picked, and the swatch the popover hangs off. */
  let picking = $state<string | null>(null);
  let at = $state<DOMRect | null>(null);

  // Reordering, by dragging a swatch.
  //
  // The swatch is the handle because it is the row's identity, and because the
  // rest of the row is fields you have to be able to click into. A press that
  // never travels is still "paint with this" — the same rule the canvas uses
  // for a click against a drag, and the reason `moved` is measured in pixels
  // rather than in whether the index changed: a drag that comes back to where
  // it started was still a drag.
  let list: HTMLDivElement | null = $state(null);
  let drag = $state<{ ch: string; from: number; over: number } | null>(null);
  let moved = false;
  /** Where the press landed. Travel is measured from here, not from the
   *  swatch's centre: a swatch is wider than the dead zone, so a press near its
   *  edge read as a drag on the first pixel of jitter and lost the click. */
  let press = { x: 0, y: 0 };

  const DEAD_ZONE = 6;

  function grab(e: PointerEvent, ch: string, from: number) {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    drag = { ch, from, over: from };
    moved = false;
    press = { x: e.clientX, y: e.clientY };
  }

  function slide(e: PointerEvent) {
    if (!drag || !list) return;
    const cells = [...list.querySelectorAll<HTMLElement>("[data-swatch]")];
    if (!cells.length) return;
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > DEAD_ZONE) moved = true;
    // Nearest centre, because a grid wraps: "the row above" is not a direction
    // a swatch can be dragged in, but "that one there" always is.
    let over = drag.over;
    let best = Infinity;
    cells.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
      if (d < best) {
        best = d;
        over = i;
      }
    });
    if (over !== drag.over) drag = { ...drag, over };
  }

  function drop() {
    if (drag && moved && drag.over !== drag.from) movePaletteChar(drag.ch, drag.over);
    drag = null;
  }

  /** Names a game reads a material by, offered as you type; any lowercase word will do. */
  const MATERIALS = [
    "wood",
    "rubber",
    "vinyl",
    "plastic",
    "steel",
    "glass",
    "stone",
    "cloth",
    "paper",
  ];
  let materialField = $state<HTMLInputElement | null>(null);

  /** The current colour's material field, taken up for `ch` (from its menu). */
  function editMaterial(ch: string) {
    editor.ink = ch;
    runTo = null;
    // The strip below shows the ink: once it has, the field is there to focus.
    void tick().then(() => {
      materialField?.focus();
      materialField?.select();
    });
  }

  function commitRename(from: string, e: Event) {
    const to = (e.target as HTMLInputElement).value.trim();
    renaming = null;
    if (to.length === 1) renameChar(from, to);
  }

  /** One swatch's actions. In a menu rather than as buttons on the row: the row
   *  is five columns already, and the list of things you can do to a colour only
   *  grows. */
  function itemsFor(ch: string, hex: string): MenuItem[] {
    const send = sendable.get(ch) ?? [];
    const clash = clashes.get(ch);
    return [
      { label: "Rename character…", hint: ch, run: () => (renaming = ch) },
      { label: "Material…", hint: node.materials?.[ch] ?? "none", run: () => editMaterial(ch) },
      {
        label: "Select its pixels",
        hint: cellsOf(ch) ? String(cellsOf(ch)) : "none on this frame",
        disabled: !cellsOf(ch),
        run: () => selectColour(ch),
      },
      cycleItem(ch),
      ...(send.length
        ? [
            {
              label: `Send to ${send.length === 1 ? send[0] : `${send.length} parts`}`,
              hint: send.length > 1 ? send.join(", ") : undefined,
              swatch: hex,
              run: () => pushColour(ch),
            } satisfies MenuItem,
          ]
        : []),
      ...(clash
        ? [
            {
              label: `Take ${clash.where}'s colour`,
              hint: clash.theirs,
              swatch: clash.theirs,
              run: () => setColour(ch, clash.theirs),
            } satisfies MenuItem,
          ]
        : []),
      { kind: "separator" as const },
      {
        label: "Remove",
        hint: unused.has(ch) ? "unused" : "erases its pixels",
        danger: true,
        run: () => removeColour(ch),
      },
    ];
  }

  /** What can move between this node and the rest of the subject. */
  function bundleItems(): MenuItem[] {
    return [
      ...(elsewhere.length
        ? [
            {
              label: `Take ${elsewhere.length} colour${elsewhere.length > 1 ? "s" : ""} from the rest`,
              hint: elsewhere.map((c) => c.ch).join(""),
              run: adoptFromBundle,
            } satisfies MenuItem,
          ]
        : []),
      ...(sendableAll
        ? [
            {
              label: "Send this palette to the rest",
              hint: `${sendableAll} colour${sendableAll > 1 ? "s" : ""}`,
              run: pushPalette,
            } satisfies MenuItem,
          ]
        : []),
    ];
  }
</script>

<Panel id="palette" title="Palette" badge={editor.path.length ? editor.path.join("/") : undefined}>
  {#snippet actions()}
    <IconButton size="sm" label="Add a colour" onclick={() => addColour("#ffffff")}>
      <Plus size={13} />
    </IconButton>
    <IconButton
      size="sm"
      ghost
      label="Palette actions"
      onclick={(e) =>
        openMenu(e, "Palette", [
          {
            label: unused.size
              ? `Remove ${unused.size} unused colour${unused.size > 1 ? "s" : ""}`
              : "Remove unused colours",
            hint: unused.size ? undefined : "every colour is in use",
            disabled: !unused.size,
            danger: true,
            run: removeUnusedColours,
          },
          cycleItem(),
          { kind: "separator" },
          { label: "Import colours…", hint: ".hex · .gpl", run: () => fileInput?.click() },
          { label: "Export as .hex", hint: "Lospec", run: () => savePalette("hex") },
          { label: "Export as .gpl", hint: "GIMP, Aseprite", run: () => savePalette("gpl") },
        ])}
    >
      <Ellipsis size={13} />
    </IconButton>
  {/snippet}

  <!--
    A grid of swatches, and one editor for whichever is selected.

    Which is what every palette-first editor has done since Deluxe Paint: the
    palette is the colours, and everything you can do TO a colour is in a
    requester for the current one. A row per colour carrying its own hex field,
    its own edit chip and its own menu button is four controls where one swatch
    would do — and none of them is reachable until you have decided which
    colour you meant anyway.

    The character is drawn ON the swatch, small, because unlike a palette index
    it is the thing that lands in the file — you have to be able to find your
    red by looking.
  -->
  <div class="grid" bind:this={list} role="listbox" aria-label="Palette" tabindex="-1">
    <button
      class="cell transparent"
      class:on={editor.ink === TRANSPARENT}
      role="option"
      aria-selected={editor.ink === TRANSPARENT}
      onclick={() => {
        editor.ink = TRANSPARENT;
        runTo = null;
      }}
      oncontextmenu={(e) =>
        openMenu(e, "Transparent", [
          { label: "Paint with it", run: () => (editor.ink = TRANSPARENT) },
          { label: "Edit", hint: "`.` is fixed", disabled: true, run: () => {} },
        ])}
      title="Transparent"
      aria-label="Transparent"
    >
      <span class="tag dark">.</span>
    </button>

    {#each entries as [ch, hex], i (ch)}
      <button
        data-swatch={ch}
        class="cell"
        class:on={editor.ink === ch}
        class:in-run={inRun.has(ch)}
        class:unused={unused.has(ch)}
        class:clash={clashes.has(ch)}
        class:sheer={alphaOf(hex) < 255}
        class:lifted={drag?.ch === ch}
        class:over={drag && drag.ch !== ch && drag.over === i}
        role="option"
        aria-selected={editor.ink === ch}
        style:--fill={hex}
        onpointerdown={(e) => grab(e, ch, i)}
        onpointermove={slide}
        onpointerup={drop}
        onpointercancel={drop}
        onclick={(e) => {
          if (moved) return;
          if (e.shiftKey && editor.ink !== TRANSPARENT) runTo = ch;
          else {
            editor.ink = ch;
            runTo = null;
          }
        }}
        ondblclick={(e) => {
          picking = ch;
          at = (e.currentTarget as HTMLElement).getBoundingClientRect();
        }}
        oncontextmenu={(e) => openMenu(e, `Colour ${ch}`, itemsFor(ch, hex))}
        title={`${ch} — ${hex}${node.materials?.[ch] ? ` · ${node.materials[ch]}` : ""}${unused.has(ch) ? " · unused" : ""}`}
        aria-label={`Colour ${ch}, ${hex}`}
      >
        <span class="tag" class:dark={light(hex)}>{ch}</span>
      </button>
    {/each}
  </div>

  {#if run.length > 1}
    <div class="run">
      <span>{run.length} colours, {run[0]} to {run[run.length - 1]}</span>
      <button class="share" onclick={cycleRun} title="Rotate these colours, one variant per step">
        <RefreshCw size={11} /> Cycle these
      </button>
    </div>
  {/if}

  <!-- The current colour, and everything you can do to it. One of these rather
       than one per entry: you have already said which colour you meant. -->
  {#if current}
    {@const hex = current[1]}
    {@const ch = current[0]}
    <div class="now">
      {#if renaming === ch}
        <!-- svelte-ignore a11y_autofocus -->
        <input
          class="ch"
          maxlength="1"
          value={ch}
          autofocus
          onblur={(e) => commitRename(ch, e)}
          onkeydown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        />
      {:else}
        <button class="ch" onclick={() => (renaming = ch)} title="Rename this character">
          {ch}
        </button>
      {/if}
      <input
        class="hextext"
        value={hex}
        spellcheck="false"
        aria-label={`Hex for ${ch}`}
        onchange={(e) => {
          const v = (e.target as HTMLInputElement).value.trim();
          if (COLOUR.test(v)) setColour(ch, v);
        }}
      />
      <button
        class="edit"
        class:sheer={alphaOf(hex) < 255}
        style:--fill={hex}
        title={`Edit ${ch}`}
        aria-label={`Edit colour ${ch}`}
        onclick={(e) => {
          picking = ch;
          at = (e.currentTarget as HTMLElement).getBoundingClientRect();
        }}
      ></button>
      <!-- The same trigger the parts rows use: one glyph for "actions",
           everywhere it is said. -->
      <IconButton
        size="sm"
        ghost
        label={`Actions for ${ch}`}
        onclick={(e) => openMenu(e, `Colour ${ch}`, itemsFor(ch, hex))}
      >
        <Ellipsis size={13} />
      </IconButton>
    </div>
    <!-- What it is made of: a name a game reads (burns, floats) by; empty for none. -->
    <label class="made">
      <span>made of</span>
      <input
        bind:this={materialField}
        value={node.materials?.[ch] ?? ""}
        placeholder="rubber, steel…"
        list="materials"
        spellcheck="false"
        aria-label={`Material of ${ch}`}
        onchange={(e) => {
          const el = e.target as HTMLInputElement;
          setMaterial(ch, el.value);
          // What it is now: the name as kept, or as it was when refused.
          el.value = node.materials?.[ch] ?? "";
        }}
        onkeydown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
    </label>
    <datalist id="materials">
      {#each MATERIALS as m (m)}
        <option value={m}></option>
      {/each}
    </datalist>
  {:else}
    <p class="note">Transparent, `.` in the file.</p>
  {/if}

  {#if shared && (elsewhere.length || sendableAll)}
    <button class="share" onclick={(e) => openMenu(e, "Colours across the parts", bundleItems())}>
      Share colours…
      <span class="tally">
        {elsewhere.length ? `${elsewhere.length} in` : ""}{elsewhere.length && sendableAll
          ? " · "
          : ""}{sendableAll ? `${sendableAll} out` : ""}
      </span>
    </button>
  {/if}
</Panel>

<!-- The palette file picker, opened from the palette's menu. -->
<input
  bind:this={fileInput}
  class="file"
  type="file"
  accept=".hex,.gpl,.txt"
  data-testid="palette-file"
  onchange={readPalette}
/>

<ColourPicker
  at={picking ? at : null}
  value={picking ? (node.palette[picking] ?? "#000000") : "#000000"}
  onchange={(v, fresh) => picking && setColour(picking, v, fresh)}
  onclose={() => {
    picking = null;
    at = null;
  }}
/>

<!-- One look of the sprite: a press anywhere on it shows it, and its name is typed over in place. -->
{#snippet chip(c: Chip)}
  <li class="chip" class:on={c.on} oncontextmenu={c.menu}>
    {#if c.rename && naming === c.label}
      {@const rename = c.rename}
      <span class="swatch" style:background={c.fill}></span>
      <!-- svelte-ignore a11y_autofocus -->
      <input
        class="hextext"
        value={c.label}
        spellcheck="false"
        autofocus
        aria-label={`Name of ${c.label}`}
        onfocus={(e) => e.currentTarget.select()}
        onblur={(e) => nameTyped(c.label, e, rename)}
        onkeydown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          else if (e.key === "Escape") naming = null;
        }}
      />
    {:else}
      <button
        class="pick"
        aria-label={c.says}
        aria-pressed={c.on}
        title={c.rename ? `${c.says}; double-click its name to rename it` : c.says}
        onclick={c.show}
      >
        <span class="swatch" style:background={c.fill}></span>
        <span
          class="label"
          role="presentation"
          ondblclick={() => {
            if (c.rename) naming = c.label;
          }}
        >
          {c.label}
        </span>
        {#if c.phases}
          <span class="count" title={`${c.phases} phases, one variant each`}>
            <RefreshCw size={10} />{c.phases}
          </span>
        {/if}
      </button>
    {/if}
    <IconButton size="sm" ghost label={`Actions for ${c.label}`} onclick={c.menu}>
      <Ellipsis size={13} />
    </IconButton>
  </li>
{/snippet}

<!-- Variants: alternate colours for some of the characters above, so one
     drawing can be recoloured without being redrawn. Picking one switches what
     the canvas and the previews show — a consumer draws exactly this. -->
<Panel id="variants" title="Variants" badge={rows.length ? String(rows.length) : undefined}>
  {#snippet actions()}
    <IconButton
      size="sm"
      label="Add a variant from the palette"
      onclick={() => addVariant(nextVariantName())}
    >
      <Plus size={13} />
    </IconButton>
  {/snippet}

  <ul>
    {@render chip({
      label: "no variant",
      says: "Show the palette",
      on: editor.variant === null,
      fill: lookOf(null),
      show: () => (editor.variant = null),
      menu: paletteMenu,
    })}
    {#each rows as row (row.kind === "cycle" ? `cycle ${row.cycle.name}` : row.name)}
      {#if row.kind === "cycle"}
        {@const c = row.cycle}
        {@render chip({
          label: c.name,
          says: `Show cycle ${c.name}`,
          on: showing?.name === c.name,
          fill: stripe(c.chars.map((ch) => node.palette[ch] ?? "transparent")),
          show: () => (editor.variant = c.phases[0]),
          menu: (e) => cycleMenu(e, c),
          rename: renameCycle,
          phases: c.phases.length,
        })}
      {:else}
        {@const name = row.name}
        {@render chip({
          label: name,
          says: `Show variant ${name}`,
          on: editor.variant === name,
          fill: lookOf(name),
          show: () => (editor.variant = name),
          menu: (e) => variantMenu(e, name),
          rename: renameVariant,
        })}
      {/if}
    {/each}
  </ul>
  {#if showingHere}
    <p class="note">
      Cycling <strong>{showingHere.name}</strong>: {showingHere.chars.join(" ")}{showingHere.reverse
        ? ", backwards"
        : ""}. Change its colours in the palette.
    </p>
  {:else if editor.variant}
    <p class="note">
      Editing <strong>{editor.variant}</strong>. The colours it leaves alone are the palette's.
    </p>
    <ul>
      {#each entries as [ch] (ch)}
        {@const own = node.variants?.[editor.variant]?.[ch]}
        <li>
          <span class="ch">{ch}</span>
          <!-- input streams through a sweep of the system picker: the first
               value opens the undo entry, the rest ride it, change closes. -->
          <input
            class="hex"
            type="color"
            value={cellColour(node, ch, editor.variant) ?? "#000000"}
            oninput={(e) => {
              setVariantColour(editor.variant!, ch, (e.target as HTMLInputElement).value, !sweep);
              sweep = true;
            }}
            onchange={() => (sweep = false)}
          />
          {#if own}
            <button
              class="drop"
              onclick={() => clearVariantColour(editor.variant!, ch)}
              title="Back to the palette's colour"
            >
              ×
            </button>
          {:else}
            <span class="hex">inherited</span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if unused.size}
    <p class="note">{unused.size} unused {unused.size === 1 ? "colour" : "colours"} (dimmed).</p>
  {/if}
  {#if entries.length >= BUDGET_NOTE_AT}
    <!-- addColour quietly no-ops when the characters run out; the budget has to
         be visible before that, not discovered as a + that stopped working. -->
    <p class="note">{entries.length} of {PALETTE_CHARS.length} characters used.</p>
  {/if}
</Panel>

<style>
  .file {
    display: none;
  }
  /* Deluxe Paint's shape: the palette IS the colours, laid out as a block you
     can scan. Six across fits a 16rem rail with room for a cell big enough to
     hit and to read a character on. */
  .grid {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 0.2rem;
  }
  .grid:focus-visible {
    outline: none;
  }
  .cell {
    position: relative;
    aspect-ratio: 1;
    padding: 0;
    border: 1px solid var(--halo-border);
    border-radius: 4px;
    cursor: pointer;
    touch-action: none;
    background: var(--fill);
  }
  /* A colour you can see through is drawn over a checker, the same way the
     canvas draws the emptiness behind the art — otherwise a pale glass and a
     pale solid are the same square. */
  .cell.sheer {
    background:
      linear-gradient(var(--fill), var(--fill)),
      repeating-conic-gradient(var(--clear) 0% 25%, var(--ground) 0% 50%) 0 0 / 8px 8px;
  }
  .transparent {
    background: repeating-conic-gradient(var(--clear) 0% 25%, var(--ground) 0% 50%) 0 0 / 8px 8px;
  }
  .cell.on {
    outline: 2px solid var(--halo-accent);
    outline-offset: 1px;
  }
  .cell:hover:not(.on) {
    border-color: var(--halo-text-light);
  }
  /* Unused is quieter, not hidden: it is still a colour the file carries. */
  .cell.unused .tag {
    opacity: 0.4;
  }
  /* Taken into a run: selected, so the accent — thinner than the ink's, which
     is the run's anchor and the colour that paints. */
  .cell.in-run:not(.on) {
    outline: 1px solid var(--halo-accent);
    outline-offset: 1px;
  }
  .cell.lifted {
    opacity: 0.45;
  }
  .cell.over {
    outline: 2px solid var(--halo-accent);
    outline-offset: 1px;
  }
  /* The character, on the swatch. Ink chosen against the colour under it, so a
     pale yellow and a near-black both stay readable. */
  .tag {
    position: absolute;
    left: 2px;
    bottom: 0;
    font-size: 0.68rem;
    line-height: 1.2;
    font-family: ui-monospace, monospace;
    color: #fff;
    text-shadow: 0 0 2px rgba(0, 0, 0, 0.9);
    pointer-events: none;
  }
  .tag.dark {
    color: #000;
    text-shadow: 0 0 2px rgba(255, 255, 255, 0.9);
  }
  /* One character means two colours somewhere else in the subject. */
  .cell.clash::after {
    content: "";
    position: absolute;
    right: -2px;
    top: -2px;
    width: 0.4rem;
    height: 0.4rem;
    border-radius: 50%;
    background: var(--halo-accent);
    box-shadow: 0 0 0 1px var(--halo-bg-light);
  }

  /* The current colour: its character, its hex, the picker, the menu. */
  .now {
    display: grid;
    grid-template-columns: 1.4rem 1fr 1.6rem 1.2rem;
    gap: 0.3rem;
    align-items: center;
  }
  .ch {
    height: 1.4rem;
    padding: 0;
    font-family: ui-monospace, monospace;
    font-size: 0.85rem;
    text-align: center;
    background: none;
    border: 1px solid transparent;
    border-radius: 3px;
    color: var(--halo-text-main);
    cursor: pointer;
  }
  .ch:hover,
  input.ch {
    border-color: var(--halo-border);
    background: var(--halo-bg-main);
  }
  .hextext {
    font-family: ui-monospace, monospace;
    font-size: 0.75rem;
    background: var(--halo-bg-main);
    color: var(--halo-text-main);
    border: 1px solid var(--halo-border);
    border-radius: 3px;
    padding: 0.15rem 0.3rem;
    min-width: 0;
  }
  /* Sized rather than left to its content: there is no content, and a button
     with none is two borders and a gap. */
  .edit {
    width: 1.6rem;
    height: 1.4rem;
    padding: 0;
    border: 1px solid var(--halo-border);
    border-radius: 3px;
    cursor: pointer;
    background: var(--fill);
  }
  .edit.sheer {
    background:
      linear-gradient(var(--fill), var(--fill)),
      repeating-conic-gradient(var(--clear) 0% 25%, var(--ground) 0% 50%) 0 0 / 6px 6px;
  }
  .edit:hover {
    border-color: var(--halo-text-light);
  }
  .made {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.4rem;
    align-items: center;
    font-size: 0.68rem;
    color: var(--halo-text-muted);
  }
  .made input {
    font-size: 0.72rem;
    background: var(--halo-bg-main);
    color: var(--halo-text-main);
    border: 1px solid var(--halo-border);
    border-radius: 3px;
    padding: 0.15rem 0.3rem;
    min-width: 0;
  }
  .made input::placeholder {
    color: var(--halo-text-light);
  }
  .share {
    font-size: 0.68rem;
    padding: 0.2rem 0.3rem;
    background: none;
    color: var(--halo-text-muted);
    border: 1px solid var(--halo-border);
    border-radius: 4px;
    cursor: pointer;
    font-variant-numeric: tabular-nums;
  }
  .run {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    font-size: 0.68rem;
    color: var(--halo-text-muted);
  }
  .run .share {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
  }
  .count {
    display: inline-flex;
    align-items: center;
    gap: 0.15rem;
    font-size: 0.68rem;
    color: var(--halo-text-muted);
    font-variant-numeric: tabular-nums;
  }
  .tally {
    color: var(--halo-text-light);
    font-size: 0.64rem;
  }
  .share:hover {
    color: var(--halo-text-main);
    border-color: var(--halo-accent);
  }
  .note {
    margin: 0;
    font-size: 0.72rem;
    color: var(--halo-text-muted);
    line-height: 1.45;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.2rem;
  }
  li {
    display: grid;
    grid-template-columns: 1.4rem 2.2rem 1fr;
    gap: 0.3rem;
    align-items: center;
  }
  li.chip {
    display: flex;
    gap: 0.4rem;
    padding: 0.15rem 0.2rem;
    background: var(--halo-bg-main);
    border: 1px solid var(--halo-border);
    border-radius: 4px;
  }
  li.chip:hover {
    border-color: var(--halo-text-light);
  }
  li.chip.on {
    border-color: var(--halo-accent);
    background: var(--halo-accent-soft);
  }
  .chip .pick,
  .chip input {
    flex: 1;
    min-width: 0;
  }
  .pick {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0;
    background: none;
    border: 0;
    color: inherit;
    font: inherit;
    font-size: 0.78rem;
    text-align: left;
    cursor: pointer;
  }
  .label {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .swatch {
    flex: none;
    width: 1.4rem;
    height: 1.4rem;
    border-radius: 3px;
  }
  .hex {
    font-size: 0.75rem;
    color: var(--halo-text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  input.hex {
    width: 100%;
    height: 1.4rem;
    padding: 0;
    background: none;
    border: 0;
    cursor: pointer;
  }
  .drop {
    justify-self: start;
    background: none;
    border: 0;
    color: var(--halo-text-muted);
    cursor: pointer;
    padding: 0;
  }
  .drop:hover {
    color: var(--halo-error);
  }
</style>
