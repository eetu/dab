<script lang="ts">
  // The palette: pick the ink, edit a colour, move a colour to a different
  // character, and drop one. Each swatch shows its character, because the
  // character is what ends up in the file and in the diff.
  import Columns2 from "@lucide/svelte/icons/columns-2";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Plus from "@lucide/svelte/icons/plus";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import {
    alphaOf,
    cellColour,
    COLOUR,
    type Cycle,
    cyclesOf,
    decalCount,
    PALETTE_CHARS,
    readPaletteFile,
    TRANSPARENT,
    variantNames,
    writePaletteFile,
  } from "dab-core";
  import { tick } from "svelte";

  import ColourPicker from "./ColourPicker.svelte";
  import {
    activeNode,
    addColour,
    addCycle,
    addOwnColour,
    addVariant,
    adoptFromBundle,
    allNodes,
    bodyPath,
    cellsOf,
    changedChars,
    clashingChars,
    clearDecals,
    clearVariantColour,
    cycleShowing,
    decalsIn,
    decalsNow,
    drawDecals,
    dropMatching,
    duplicateVariant,
    editor,
    handVariant,
    importColours,
    looksApart,
    matchingChars,
    movePaletteChar,
    nodeName,
    onSlices,
    ownColours,
    paletteElsewhere,
    pickOwn,
    pushColour,
    pushPalette,
    pushTargets,
    recolour,
    removeColour,
    removeCycle,
    removeOwnColour,
    removeUnusedColours,
    removeVariant,
    renameChar,
    renameCycle,
    renameVariant,
    replaceColour,
    reverseCycle,
    selectColour,
    setColour,
    setMaterial,
    setPlaying,
    swapInks,
    takeInk,
    unusedNow,
  } from "./editor.svelte";
  import { downloadBytes } from "./files";
  import IconButton from "./IconButton.svelte";
  import { type MenuItem, openMenu } from "./menu.svelte";
  import Panel from "./Panel.svelte";
  import { endPeek, peek, startPeek } from "./peek.svelte";

  // Every node keeps its own palette: a B on the body and a B on the door are
  // not the same colour, and inheriting would make a cell's colour depend on a
  // parent the consumer may not have.
  const node = $derived(activeNode());
  const entries = $derived(Object.entries(node.palette));
  const unused = $derived(new Set(unusedNow()));
  const variants = $derived(variantNames(node));

  // While a variant is on screen the panel IS that variant: what a swatch shows is what the
  // canvas paints, and what is changed here is changed in the variant alone. The palette's own
  // colour is an edge on the swatch, which slides out over it while C is held.
  const look = $derived(handVariant());
  const shown = (ch: string) => cellColour(node, ch, look) ?? node.palette[ch];
  const changed = $derived(new Set(changedChars()));
  const own = (ch: string) => !!look && ch in (node.variants?.[look] ?? {});
  /** The colours the variant alone has, for its decals. */
  const extra = $derived(ownColours());

  /** What the panel's colours are of: the part in hand, and the variant shown. */
  const subject = $derived(
    [bodyPath().length && nodeName(bodyPath()), look].filter(Boolean).join(" · "),
  );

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
    const path = editor.path.length ? editor.path : [editor.sprite.name];
    const name = (look ? [...path, look] : path).join("-");
    const colours = Object.fromEntries(entries.map(([ch]) => [ch, shown(ch)]));
    const text = writePaletteFile(colours, format, name);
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
        label: on ? "Show the palette instead" : "Show",
        run: () => (editor.variant = on ? null : c.phases[0]),
      },
      { label: "Rename…", run: () => (naming = c.name) },
      {
        label: "Play",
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
      { label: "Show", run: () => (editor.variant = null) },
      { label: "New variant", run: () => addVariant(nextVariantName()) },
    ]);
  }

  /** A variant row's verbs — the same set a palette swatch answers with, said
   *  about a colourway instead of a colour. */
  function variantMenu(e: MouseEvent, name: string) {
    const matching = matchingChars(name).length;
    const decals = decalCount(node, name);
    openMenu(e, name, [
      {
        label: editor.variant === name ? "Show the palette instead" : "Show",
        run: () => (editor.variant = editor.variant === name ? null : name),
      },
      { label: "Rename…", run: () => (naming = name) },
      { label: "Duplicate", run: () => duplicateVariant(name) },
      {
        label: "Drop colours that match the palette",
        hint: matching ? String(matching) : "none",
        disabled: !matching,
        run: () => dropMatching(name),
      },
      { kind: "separator" },
      {
        label: "Remove the decals",
        hint: decals ? `${decals} pixels` : "none",
        disabled: !decals,
        danger: true,
        run: () => clearDecals(name),
      },
      { label: "Remove", danger: true, run: () => removeVariant(name) },
    ]);
  }

  /** The entry the detail strip is about: whatever the ink is set to. */
  const current = $derived(
    entries.find(([ch]) => ch === editor.ink) ??
      extra.filter(({ ch }) => ch === editor.ink).map(({ ch, hex }) => [ch, hex])[0] ??
      null,
  );

  /** ⌘ takes a swatch as the second colour, as it draws with the second on the canvas. */
  const asSecond = (e: MouseEvent) => e.metaKey || e.ctrlKey;
  const secondItem = (ch: string, take = () => takeInk(ch, true)): MenuItem => ({
    label: "Use as the second colour",
    hint: "⌘-click",
    disabled: editor.ink2 === ch,
    run: take,
  });
  /** Draw the whole colour in the one in hand, or in the second where it is the one in hand. */
  function replaceItem(ch: string): MenuItem {
    const to = editor.ink === ch ? editor.ink2 : editor.ink;
    const why = unused.has(ch)
      ? "nothing is drawn in it"
      : to === ch || !(to in node.palette)
        ? "select another colour first"
        : null;
    return {
      label: why ? "Replace with…" : `Replace with ${to}`,
      hint: why ?? "every frame" + (onSlices() ? " and layer" : ""),
      swatch: why ? undefined : hexOf(to),
      disabled: !!why,
      run: () => replaceColour(ch, to),
    };
  }
  /** A colour in hand, as it is painted. */
  const hexOf = (ch: string) =>
    (ch === TRANSPARENT ? null : cellColour(node, ch, look)) ?? "transparent";
  const SWAP =
    "Hold ⌘ to draw with the second colour, and ⌘-click a colour to choose it.\nClick to swap the two (X)";
  const nameOf = (ch: string) => (ch === TRANSPARENT ? "transparent" : ch);

  /** Whether a colour is light enough that its character needs dark ink. Also
   *  true of a very see-through one, which sits on the pale checker. */
  function light(hex: string): boolean {
    const n = parseInt(hex.slice(1, 7), 16) || 0;
    const l = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
    return alphaOf(hex) < 110 || l > 140;
  }

  let renaming = $state<string | null>(null);
  /** The character being picked, in the variant it was opened on or in the palette, and the swatch
   *  the popover hangs off. */
  let picking = $state<{ ch: string; variant: string | null } | null>(null);
  let at = $state<DOMRect | null>(null);

  function pick(ch: string, el: Element, variant: string | null = look) {
    picking = { ch, variant };
    at = el.getBoundingClientRect();
  }

  /** The same from a menu: the picker opens at the colour's swatch. */
  function pickAtSwatch(of: "swatch" | "own", ch: string, variant: string | null = look) {
    const cells = list?.parentElement?.querySelectorAll<HTMLElement>(`[data-${of}]`) ?? [];
    const cell = [...cells].find((el) => el.dataset[of] === ch);
    if (cell) pick(ch, cell, variant);
  }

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
      {
        label: look ? `Edit the colour in ${look}…` : "Edit the colour…",
        run: () => pickAtSwatch("swatch", ch),
      },
      secondItem(ch),
      ...(look
        ? [
            {
              label: "Back to the palette's colour",
              hint: own(ch) ? hex : "already is",
              swatch: hex,
              disabled: !own(ch),
              run: () => clearVariantColour(look, ch),
            } satisfies MenuItem,
            {
              label: "Edit the palette's colour…",
              run: () => pickAtSwatch("swatch", ch, null),
            } satisfies MenuItem,
          ]
        : []),
      { kind: "separator" as const },
      { label: "Rename character…", hint: ch, run: () => (renaming = ch) },
      { label: "Material…", hint: node.materials?.[ch] ?? "none", run: () => editMaterial(ch) },
      {
        label: "Select the pixels",
        hint: cellsOf(ch) ? String(cellsOf(ch)) : "none on this frame",
        disabled: !cellsOf(ch),
        run: () => selectColour(ch),
      },
      replaceItem(ch),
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

  /** The same of a colour the variant alone has. */
  function ownItems(ch: string): MenuItem[] {
    const here = decalsIn(ch);
    return [
      {
        label: "Edit the colour…",
        run: () => pickAtSwatch("own", ch),
      },
      secondItem(ch, () => pickOwn(ch, true)),
      { kind: "separator" },
      { label: "Rename character…", hint: ch, run: () => (pickOwn(ch, false), (renaming = ch)) },
      {
        label: "Material…",
        hint: node.materials?.[ch] ?? "none",
        run: () => (pickOwn(ch, false), editMaterial(ch)),
      },
      {
        label: "Select the pixels",
        hint: here ? String(here) : "none on this frame",
        disabled: !here,
        run: () => (pickOwn(ch, false), selectColour(ch)),
      },
      { kind: "separator" },
      {
        label: "Remove",
        hint: "erases its decals",
        danger: true,
        run: () => removeOwnColour(ch),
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

<Panel id="palette" title="Palette" badge={subject || undefined}>
  {#snippet actions()}
    {#if looksApart()}
      <IconButton
        size="sm"
        label="Compare with the palette"
        hint="Hold to compare with the palette (C)"
        active={peek.on}
        onpress={() => startPeek()}
        onrelease={endPeek}
      >
        <Columns2 size={13} />
      </IconButton>
    {/if}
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
          {
            label: "Export as .hex",
            hint: look ? `Lospec · ${look}` : "Lospec",
            run: () => savePalette("hex"),
          },
          {
            label: "Export as .gpl",
            hint: look ? `GIMP, Aseprite · ${look}` : "GIMP, Aseprite",
            run: () => savePalette("gpl"),
          },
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
  <div
    class={["grid", { peek: peek.on }]}
    bind:this={list}
    role="listbox"
    aria-label="Palette"
    tabindex="-1"
  >
    <button
      class={[
        "cell transparent",
        { on: editor.ink === TRANSPARENT, second: editor.ink2 === TRANSPARENT },
      ]}
      role="option"
      aria-selected={editor.ink === TRANSPARENT}
      onclick={(e) => {
        takeInk(TRANSPARENT, asSecond(e));
        if (!asSecond(e)) runTo = null;
      }}
      oncontextmenu={(e) =>
        openMenu(e, "Transparent", [
          { label: "Paint transparent", run: () => takeInk(TRANSPARENT, false) },
          secondItem(TRANSPARENT),
          { label: "Edit", hint: "`.` is fixed", disabled: true, run: () => {} },
        ])}
      title="Transparent"
      aria-label="Transparent"
    >
      <span class="tag dark">.</span>
    </button>

    {#each entries as [ch, base], i (ch)}
      {const hex = $derived(shown(ch))}
      {const apart = $derived(changed.has(ch))}
      <button
        data-swatch={ch}
        class={[
          "cell",
          {
            on: editor.ink === ch,
            second: editor.ink2 === ch,
            "in-run": inRun.has(ch),
            unused: unused.has(ch),
            clash: clashes.has(ch),
            sheer: alphaOf(hex) < 255,
            lifted: drag?.ch === ch,
            over: drag && drag.ch !== ch && drag.over === i,
          },
        ]}
        role="option"
        aria-selected={editor.ink === ch}
        style:--fill={hex}
        onpointerdown={(e) => grab(e, ch, i)}
        onpointermove={slide}
        onpointerup={drop}
        onpointercancel={drop}
        onclick={(e) => {
          if (moved) return;
          if (asSecond(e)) takeInk(ch, true);
          else if (e.shiftKey && editor.ink !== TRANSPARENT) runTo = ch;
          else {
            editor.ink = ch;
            runTo = null;
          }
        }}
        ondblclick={(e) => pick(ch, e.currentTarget)}
        oncontextmenu={(e) => openMenu(e, `Colour ${ch}`, itemsFor(ch, base))}
        title={`${ch} — ${hex}${apart ? ` in ${look}, ${base} in the palette` : ""}${node.materials?.[ch] ? ` · ${node.materials[ch]}` : ""}${unused.has(ch) ? " · unused" : ""}`}
        aria-label={`Colour ${ch}, ${hex}${apart ? ` in ${look}` : ""}`}
      >
        {#if apart}{@render under(base)}{/if}
        <span class={["tag", { dark: light(hex) }]}>{ch}</span>
      </button>
    {/each}
  </div>

  {#if look}
    <!-- What the variant alone has: whether it is drawn on, and the colours only it knows. -->
    <div class={["alone", { on: decalsNow() }]}>
      <label title="Draw decals, such as rust or lettering, that only this variant has (D)">
        <input
          type="checkbox"
          checked={!!decalsNow()}
          onchange={(e) => {
            drawDecals(e.currentTarget.checked);
            e.currentTarget.checked = !!decalsNow();
          }}
        />
        Draw only in {look}
      </label>
      <IconButton
        size="sm"
        ghost
        label={`Add a colour only ${look} has`}
        onclick={() => addOwnColour("#ffffff")}
      >
        <Plus size={13} />
      </IconButton>
    </div>
    {#if extra.length}
      <div class="grid" role="listbox" aria-label={`Colours only ${look} has`} tabindex="-1">
        {#each extra as { ch, hex } (ch)}
          <button
            class={[
              "cell",
              { on: editor.ink === ch, second: editor.ink2 === ch, sheer: alphaOf(hex) < 255 },
            ]}
            role="option"
            aria-selected={editor.ink === ch}
            style:--fill={hex}
            onclick={(e) => {
              pickOwn(ch, asSecond(e));
              if (!asSecond(e)) runTo = null;
            }}
            ondblclick={(e) => pick(ch, e.currentTarget)}
            oncontextmenu={(e) => openMenu(e, `Colour ${ch}, only in ${look}`, ownItems(ch))}
            title={`${ch} — ${hex}, only in ${look}${node.materials?.[ch] ? ` · ${node.materials[ch]}` : ""}`}
            aria-label={`Colour ${ch}, ${hex}, only in ${look}`}
            data-own={ch}
          >
            <span class={["tag", { dark: light(hex) }]}>{ch}</span>
          </button>
        {/each}
      </div>
    {/if}
  {/if}

  {#if run.length > 1}
    <div class="run">
      <span>{run.length} colours, {run[0]} to {run[run.length - 1]}</span>
      <button class="share" onclick={cycleRun} title="Rotate these colours, one variant per step">
        <RefreshCw size={11} /> Cycle these
      </button>
    </div>
  {/if}

  <!-- The two colours in hand, the one that draws in front, and everything you can do to the
       first. One of these rather than one per entry: you have already said which colour you meant. -->
  <div class="hand">
    <button
      class={["inks", { swapped: editor.second }]}
      onclick={swapInks}
      aria-label={`Swap the colours: ${nameOf(editor.ink)}, and ${nameOf(editor.ink2)} with ⌘`}
      title={SWAP}
    >
      <span class="ink two" style:--fill={hexOf(editor.ink2)}></span>
      <span class="ink" style:--fill={hexOf(editor.ink)}></span>
    </button>
    {#if current}
      {const [ch, base] = $derived(current)}
      {const hex = $derived(shown(ch))}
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
          aria-label={`Hex for ${ch}${look ? ` in ${look}` : ""}`}
          onchange={(e) => {
            const v = (e.target as HTMLInputElement).value.trim();
            if (COLOUR.test(v)) recolour(look, ch, v);
          }}
        />
        <button
          class={["edit", { sheer: alphaOf(hex) < 255, peek: peek.on }]}
          style:--fill={hex}
          title={`Edit ${ch}${look ? ` in ${look}` : ""}`}
          aria-label={`Edit colour ${ch}`}
          onclick={(e) => pick(ch, e.currentTarget)}
        >
          {#if changed.has(ch) && ch in node.palette}{@render under(base)}{/if}
        </button>
        <!-- The same trigger the parts rows use: one glyph for "actions",
           everywhere it is said. -->
        <IconButton
          size="sm"
          ghost
          label={`Actions for ${ch}`}
          onclick={(e) =>
            openMenu(e, `Colour ${ch}`, ch in node.palette ? itemsFor(ch, base) : ownItems(ch))}
        >
          <Ellipsis size={13} />
        </IconButton>
      </div>
    {:else}
      <p class="note">Transparent, `.` in the file.</p>
    {/if}
  </div>
  {#if current}
    {const [ch, base] = $derived(current)}
    {#if look && ch in node.palette}
      <label class="own" title={`Off: the palette's colour, ${base}`}>
        <input
          type="checkbox"
          checked={own(ch)}
          onchange={(e) => {
            if (e.currentTarget.checked) recolour(look, ch, base);
            else clearVariantColour(look, ch);
            // What it is now: a borrowed part refuses both.
            e.currentTarget.checked = own(ch);
          }}
        />
        Own colour in {look}
      </label>
    {/if}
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

<!-- The palette's own colour, at the edge of the variant's. -->
{#snippet under(base: string)}
  <span class={["base", { sheer: alphaOf(base) < 255 }]} style:--base={base}></span>
{/snippet}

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
  value={(picking && cellColour(node, picking.ch, picking.variant)) ?? "#000000"}
  label={look && picking ? `${picking.ch} in ${picking.variant ?? "the palette"}` : undefined}
  onchange={(v, fresh) => picking && recolour(picking.variant, picking.ch, v, fresh)}
  onclose={() => {
    picking = null;
    at = null;
  }}
/>

<!-- One look of the sprite: a press anywhere on it shows it, and its name is typed over in place. -->
{#snippet chip(c: Chip)}
  <li class={["chip", { on: c.on }]} oncontextmenu={c.menu}>
    {#if c.rename && naming === c.label}
      {const rename = $derived(c.rename)}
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
    <IconButton size="sm" label="Add a variant" onclick={() => addVariant(nextVariantName())}>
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
        {const c = $derived(row.cycle)}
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
        {const name = $derived(row.name)}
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
  /* The second colour in hand: the same ring, without the accent of the one that draws. */
  .cell.second:not(.on) {
    outline: 2px solid var(--halo-text-light);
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
  /* The palette's own colour behind a variant's: an edge at rest, half the swatch while held. */
  .base {
    position: absolute;
    top: 0;
    bottom: 0;
    left: calc(100% - 8px);
    right: 0;
    /* The swatch's own corners, inside its border; and a hairline of the panel between the two. */
    border-radius: 3px;
    box-shadow: -1px 0 0 var(--halo-bg-light);
    background: var(--base);
    pointer-events: none;
    transition: left 100ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .base.sheer {
    background:
      linear-gradient(var(--base), var(--base)),
      repeating-conic-gradient(var(--clear) 0% 25%, var(--ground) 0% 50%) 0 0 / 8px 8px;
  }
  .peek .base {
    left: 50%;
    transition-duration: 140ms;
  }
  @media (prefers-reduced-motion: reduce) {
    .base {
      transition: none;
    }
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
  .hand {
    display: grid;
    grid-template-columns: 2rem 1fr;
    gap: 0.4rem;
    align-items: center;
  }
  .inks {
    position: relative;
    height: 1.7rem;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
  }
  .ink {
    position: absolute;
    left: 0;
    top: 0;
    width: 1.25rem;
    height: 1.15rem;
    border: 1px solid var(--halo-border);
    border-radius: 3px;
    box-shadow: 0 0 0 1px var(--halo-bg-light);
    background:
      linear-gradient(var(--fill), var(--fill)),
      repeating-conic-gradient(var(--clear) 0% 25%, var(--ground) 0% 50%) 0 0 / 6px 6px;
  }
  .ink.two {
    left: auto;
    top: auto;
    right: 0;
    bottom: 0;
  }
  .inks:hover .ink {
    border-color: var(--halo-text-light);
  }
  .inks:not(.swapped) .ink:not(.two),
  .swapped .two {
    z-index: 1;
    border-color: var(--halo-accent);
  }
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
    position: relative;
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
  .alone {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.15rem 0.2rem 0.15rem 0.35rem;
    border: 1px solid var(--halo-border);
    border-radius: 4px;
    font-size: 0.72rem;
    color: var(--halo-text-muted);
  }
  .alone.on {
    border-color: var(--halo-accent);
    background: var(--halo-accent-soft);
    color: var(--halo-text-main);
  }
  .alone label {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 0.35rem;
    cursor: pointer;
  }
  .alone input {
    margin: 0;
  }
  .own {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.72rem;
    color: var(--halo-text-muted);
  }
  .own input {
    margin: 0;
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
  li.chip {
    display: flex;
    align-items: center;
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
</style>
