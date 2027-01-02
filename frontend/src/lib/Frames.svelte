<script lang="ts">
  // The timeline: the node's frames, and the animations that name runs of them.
  //
  // One object with one axis. The frames were a row and the animations a column
  // beside them, each animation listing its frames again as chips — three
  // reading directions for one subject, and the only link between "1 2 3" and
  // the thumbnails was matching digits by eye. Aseprite's arrangement instead:
  // an animation is a BAR under the frames it covers, so which frames it holds
  // is answered by position.
  //
  // The bar is built from one cell per frame rather than a span, because a run
  // here is an arbitrary list — reversed, with holds — so it can have gaps, and
  // a gap is a hole in the bar rather than a lie about its extent.
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Copy from "@lucide/svelte/icons/copy";
  import Eclipse from "@lucide/svelte/icons/eclipse";
  import Pause from "@lucide/svelte/icons/pause";
  import Play from "@lucide/svelte/icons/play";
  import Plus from "@lucide/svelte/icons/plus";
  import SkipBack from "@lucide/svelte/icons/skip-back";
  import Trash from "@lucide/svelte/icons/trash-2";
  import { isPartRef, sliceOf, type SpriteBody } from "dab-core";

  import { ask } from "./dialog.svelte";
  import {
    activeNode,
    addAnimation,
    addFrame,
    appendToAnimation,
    beginTurn,
    bodyPath,
    celStep,
    duplicateFrame,
    editor,
    frameOf,
    letGoOfCel,
    moveAnimation,
    moveFrame,
    nodeName,
    noPlay,
    pathKey,
    perspective,
    readOnly,
    removeAnimation,
    removeFrame,
    renameAnimation,
    resolvePart,
    rewind,
    selectNode,
    setAnimationFrames,
    setCel,
    setPlaying,
    shownFrame,
    stepOf,
    turnFrame,
    turning,
  } from "./editor.svelte";
  import IconButton from "./IconButton.svelte";
  import { landing } from "./landing";
  import { type MenuItem, openMenu, thenMenu } from "./menu.svelte";
  import Panel from "./Panel.svelte";
  import { panels, toggleFold } from "./panels.svelte";
  import { type PartFiles, partItems } from "./partmenu.svelte";
  import Thumbnail from "./Thumbnail.svelte";

  let files: PartFiles = $props();

  // The strip belongs to the node being edited: a part has its own frames, which
  // is the whole reason a door can be open while the body is dented.
  const node = $derived(activeNode());
  const frames = $derived(node.frames);
  const lanes = $derived(Object.entries(node.animations ?? {}));

  /** A run shows its SEQUENCE — draggable steps — when it is the one selected,
   *  or when it does not simply play in strip order. Position cannot say "1 3 2"
   *  or "hold frame 2", so something has to, and a bar of cells cannot be it. */
  const sequenced = (name: string, run: number[]) => editor.animation === name || !ascending(run);

  /**
   * The dope sheet: a row per part under the strip, saying what each part shows
   * at each frame — the detail under the subject, as Aseprite has a row per
   * layer under its frames. The subject is what plays; this is where you see,
   * and get to, the piece of it you want to draw.
   */
  type Track = { path: string[]; node: SpriteBody | null; depth: number; borrowed: boolean };
  const tracks = $derived.by(() => {
    const out: Track[] = [];
    const walk = (n: SpriteBody, path: string[], depth: number) => {
      for (const p of n.parts ?? []) {
        const sub = [...path, p.name];
        const borrowed = isPartRef(p);
        out.push({ path: sub, node: borrowed ? resolvePart(p.use) : p, depth, borrowed });
        if (!borrowed) walk(p, sub, depth + 1);
      }
    };
    // The parts are the sprite's whichever of its slices is drawn on.
    if (sliceOf(editor.path) === null) walk(node, editor.path, 0);
    else walk(editor.sprite, [], 0);
    return out;
  });
  const FOLD = "frames-parts";
  const tracksOpen = $derived(tracks.length > 0 && !panels.folded[FOLD]);
  /** The rows the tracks take: their heading, and one each while open. */
  const trackRows = $derived(tracks.length ? 1 + (tracksOpen ? tracks.length : 0) : 0);

  /** A cell of a track: draw that part, at the frame it shows there. */
  function drawCel(t: Track, frame: number) {
    selectNode(t.path);
    if (!t.borrowed) editor.frame = frame;
  }

  /** Why a part at a frame of the strip has no step of its own to change. */
  function noStep(t: Track, i: number): string {
    if (t.borrowed) return "it is another sprite's";
    if (!editor.animation) return "no animation selected";
    return stepOf(i) < 0 ? `not in ${editor.animation}` : "on every frame";
  }

  /** A cell's own verbs, before its part's: which frame the part shows there. */
  function celMenu(e: MouseEvent, t: Track, i: number, shown: number) {
    const name = t.path.join("/");
    const at = celStep(t.path, i);
    const count = t.node?.frames.length ?? 0;
    const pick = () =>
      thenMenu(
        at ? `${name} at frame ${i + 1} of ${at.name}` : `${name} on every frame`,
        Array.from({ length: count }, (_, f) => ({
          label: `Frame ${f + 1}`,
          hint: f === shown ? "shown now" : undefined,
          picture: { node: t.node!, frame: f, base: t.path },
          run: () => setCel(t.path, i, f),
        })),
        shown,
      );
    openMenu(e, name, [
      {
        label: at ? "Show another frame here…" : "Hold one frame…",
        hint: count < 2 ? "it has only one" : at ? at.name : noStep(t, i),
        disabled: count < 2,
        run: pick,
      },
      ...(typeof editor.shown[pathKey(t.path)] === "number"
        ? [{ label: "Stop holding", run: () => letGoOfCel(t.path) }]
        : []),
      { kind: "separator" },
      ...partItems(t.path, files),
    ]);
  }

  /** Which grid row each lane sits on: a sequenced one takes two. Counted
   *  rather than indexed, or the lanes under an expanded one sit on its steps. */
  const laneRows = $derived.by(() => {
    let row = 2 + trackRows;
    return lanes.map(([name, list]) => {
      const at = row;
      row += sequenced(name, list) ? 2 : 1;
      return at;
    });
  });
  const afterLanes = $derived(
    2 + trackRows + lanes.reduce((n, [name, list]) => n + (sequenced(name, list) ? 2 : 1), 0),
  );
  const where = $derived(nodeName(bodyPath()));

  // The play head belongs to the surface — the strip only follows it, so the
  // two can never be showing different frames.
  const playFrame = $derived(shownFrame(node));

  /** A run being swept out by a drag along one lane. Held here rather than
   *  committed, so a whole sweep is one undo entry. */
  let sweep: { name: string; from: number; to: number; moved: boolean } | null = $state(null);

  /**
   * Reordering is the PLATFORM's drag and drop, as `../nib`'s layer list does it.
   *
   * A pointer-driven version worked in Chrome and did nothing in Safari, for the
   * reason it should have been a hint: Safari was already trying to start a
   * native drag on the press, took the gesture, and stopped sending pointermoves.
   * Doing it the browser's way costs less code and brings the rest with it — the
   * drag image under the cursor, the cursor itself, Escape to abandon, and the
   * autoscroll when a long strip runs off the edge.
   *
   * What is carried is an index, not a thing: a frame of the node being edited,
   * or a step of one run. `where` keeps the two apart, so a step cannot land in
   * the strip and a frame cannot land in a run.
   */
  let lifted: { where: "frame" | "step"; name?: string; at: number } | null = $state(null);
  /** The frame or step the pointer is over, and which side of it. */
  let over: { where: "frame" | "step"; name?: string; at: number; after: boolean } | null =
    $state(null);

  const dropAt = (e: DragEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return (e.clientX - r.left) / r.width > 0.5;
  };

  function liftFrame(e: DragEvent, i: number) {
    if (readOnly() || frames.length < 2) return e.preventDefault();
    lifted = { where: "frame", at: i };
    if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
  }

  function liftStep(e: DragEvent, name: string, j: number) {
    if (readOnly()) return e.preventDefault();
    lifted = { where: "step", name, at: j };
    if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
  }

  /** Only over something the lifted thing can land on — a step drags within its
   *  own run, and a frame within the strip. preventDefault is what says so: no
   *  call, no drop, and the cursor says no without a word from us. */
  function dragOver(e: DragEvent, where: "frame" | "step", at: number, name?: string) {
    if (!lifted || lifted.where !== where || lifted.name !== name) return;
    e.preventDefault();
    over = { where, name, at, after: dropAt(e) };
  }

  function drop(e: DragEvent, list?: number[]) {
    // The app's own drop is for FILES — a frame landing in the strip is not a
    // sprite arriving from the desktop.
    e.preventDefault();
    e.stopPropagation();
    if (lifted && over && lifted.where === over.where && lifted.name === over.name) {
      const to = landing(lifted.at, over.at, over.after);
      if (to !== lifted.at) {
        if (lifted.where === "frame") moveFrame(lifted.at, to);
        else if (list && over.name) {
          const next = [...list];
          const [moved] = next.splice(lifted.at, 1);
          next.splice(to, 0, moved);
          setAnimationFrames(over.name, next);
        }
      }
    }
    endDrag();
  }

  const endDrag = () => {
    lifted = null;
    over = null;
  };

  /**
   * The frame a hovered step names.
   *
   * The strip is pictures, not numbers: a thumbnail says which frame it is
   * better than a label over the art ever did. What the label was still good for
   * was reading a run — "1 2 3 4 3 2" has to point at something — so pointing at
   * a step lights the frame it plays instead. A link on demand beats a number on
   * every thumbnail forever.
   */
  let linked = $state<number | null>(null);

  const marks = (where: "frame" | "step", at: number, name?: string) => ({
    lifted: lifted?.where === where && lifted.name === name && lifted.at === at,
    before: over?.where === where && over.name === name && over.at === at && !over.after,
    after: over?.where === where && over.name === name && over.at === at && over.after,
  });

  const span = (s: { from: number; to: number }) => {
    const [a, b] = s.from <= s.to ? [s.from, s.to] : [s.to, s.from];
    return Array.from({ length: b - a + 1 }, (_, i) => a + i);
  };

  /** What a lane shows: the swept range while it is being dragged, its own run
   *  the rest of the time. */
  const runOf = (name: string, list: number[]) =>
    sweep?.name === name && sweep.moved ? span(sweep) : list;

  /** A run that plays its frames in strip order, each once. Gaps are fine — the
   *  bar shows those as holes. Those need no numbers; a reversed or held run
   *  does, because position alone cannot say it. */
  const ascending = (list: number[]) => list.every((f, i) => i === 0 || f > list[i - 1]);

  const refuse = (why: string) => {
    editor.status = why;
    editor.statusBad = true;
  };

  /** Click a cell: put that frame in the run, or take it out. Sorted back into
   *  place for a run that plays in strip order, appended for one that has an
   *  order of its own — inserting into "3 2 1" by index would be a guess. */
  function toggle(name: string, list: number[], i: number) {
    if (readOnly()) return refuse(readOnly()!);
    if (list.includes(i)) {
      const next = list.filter((f) => f !== i);
      if (!next.length) {
        return refuse(`${name} needs a frame — remove the animation instead`);
      }
      return setAnimationFrames(name, next);
    }
    setAnimationFrames(name, ascending(list) ? [...list, i].sort((a, b) => a - b) : [...list, i]);
  }

  function sweepDown(e: PointerEvent, name: string, i: number) {
    if (readOnly()) return;
    e.preventDefault();
    sweep = { name, from: i, to: i, moved: false };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* a synthetic pointer: the sweep still tracks, it just isn't captured */
    }
  }

  function sweepOver(name: string, i: number) {
    if (!sweep || sweep.name !== name || sweep.to === i) return;
    sweep = { ...sweep, to: i, moved: true };
  }

  /** A press that never left its cell is a click — toggle that one frame. One
   *  that travelled is a drag, and the run becomes what it swept. */
  function sweepUp(name: string, list: number[]) {
    if (!sweep || sweep.name !== name) return;
    const s = sweep;
    sweep = null;
    if (s.moved) setAnimationFrames(name, span(s));
    else toggle(name, list, s.from);
  }

  /** `animation`, `animation 2`, … — a name to rename rather than a prompt to fill. */
  function nextName() {
    const taken = new Set(lanes.map(([n]) => n));
    if (!taken.has("animation")) return "animation";
    for (let i = 2; ; i++) if (!taken.has(`animation ${i}`)) return `animation ${i}`;
  }

  async function rename(from: string) {
    const to = await ask({
      title: "Rename animation",
      label: "Name",
      value: from,
      note: "A game plays it by this name.",
      confirm: "Rename",
    });
    if (to) renameAnimation(from, to);
  }

  /** Play it. Not "select it and then go and find the play button", which is
   *  what the triangle used to do — it promised something it left to someone
   *  else. A run of one frame is a state: choosing it is the whole of it. */
  function toggleRun(name: string) {
    if (editor.animation === name && editor.playing) return setPlaying(false);
    editor.animation = name;
    editor.playhead = 0;
    setPlaying(true);
    if (!editor.playing) editor.frame = node.animations?.[name]?.[0] ?? editor.frame;
  }

  // The strip follows the frame the way the frame follows the keys: stepping
  // with , and . onto a thumbnail that has scrolled out of view otherwise moves
  // the selection somewhere the eye cannot follow.
  let strip: HTMLElement | null = $state(null);
  $effect(() => {
    void editor.frame;
    const box = strip;
    const on = box?.querySelector(".frame.on") as HTMLElement | null;
    const first = box?.querySelector(".frame") as HTMLElement | null;
    if (!box || !on || !first) return;
    // scrollIntoView cannot be used here: the name gutter is STICKY, so it counts
    // as scrollport that the frame behind it is "in", and stepping to frame 1
    // left it parked underneath the names. The gutter's width is exactly where
    // the first frame starts, so ask the strip rather than a constant.
    const origin = box.getBoundingClientRect().left - box.scrollLeft;
    const gutter = first.getBoundingClientRect().left - origin;
    const left = on.getBoundingClientRect().left - origin;
    const right = left + on.offsetWidth;
    if (left - box.scrollLeft < gutter) box.scrollLeft = left - gutter;
    else if (right - box.scrollLeft > box.clientWidth) box.scrollLeft = right - box.clientWidth;
  });

  /** The header buttons act on the frame being edited; this menu acts on the
   *  thumbnail under the cursor — same verbs, said where you are pointing. */
  function frameMenu(e: MouseEvent, i: number) {
    const why = readOnly();
    const parted = !!activeNode().parts?.length;
    const items: MenuItem[] = [
      // The way in from the strip: turn THIS frame, and keep turning along it —
      // the mode stays open while you pick the next one.
      {
        label: turning.on ? "Turn this frame" : "Rotate…",
        hint: parted
          ? "parts do not turn — flatten first"
          : perspective.on
            ? "put the perspective brush down first"
            : (why ?? undefined),
        disabled: !!why || parted || perspective.on,
        run: () => {
          if (turning.on) return turnFrame(i);
          editor.frame = i;
          beginTurn(true);
        },
      },
      { kind: "separator" },
      { label: "Duplicate", hint: why ?? undefined, disabled: !!why, run: () => duplicateFrame(i) },
      { label: "Add frame after", disabled: !!why, run: () => addFrame(i) },
      {
        label: "Remove",
        hint: frames.length < 2 ? "the last frame stays" : (why ?? undefined),
        disabled: frames.length < 2 || !!why,
        danger: true,
        run: () => removeFrame(i),
      },
      { kind: "separator" },
      { label: "Move earlier", disabled: i === 0 || !!why, run: () => moveFrame(i, i - 1) },
      {
        label: "Move later",
        disabled: i === frames.length - 1 || !!why,
        run: () => moveFrame(i, i + 1),
      },
    ];
    if (lanes.length) {
      items.push({ kind: "separator" });
      for (const [name] of lanes) {
        items.push({
          label: `Add to ${name}`,
          disabled: !!why,
          run: () => appendToAnimation(name, i),
        });
      }
    }
    openMenu(e, `Frame ${i + 1}`, items);
  }

  /** One STEP's verbs. A step is a position in the run, not a frame: removing
   *  one leaves the frame where it is, and holding it plays it twice. */
  function stepMenu(e: MouseEvent, name: string, list: number[], j: number) {
    const why = readOnly();
    const at = (next: number[]) => () => setAnimationFrames(name, next);
    const swap = (k: number) => {
      const next = [...list];
      [next[j], next[k]] = [next[k], next[j]];
      return next;
    };
    openMenu(e, `${name} · step ${j + 1}`, [
      { label: `Go to frame ${list[j] + 1}`, run: () => (editor.frame = list[j]) },
      {
        label: "Hold longer",
        hint: why ?? undefined,
        disabled: !!why,
        run: at([...list.slice(0, j + 1), list[j], ...list.slice(j + 1)]),
      },
      { kind: "separator" },
      { label: "Move earlier", disabled: j <= 0 || !!why, run: at(swap(j - 1)) },
      { label: "Move later", disabled: j >= list.length - 1 || !!why, run: at(swap(j + 1)) },
      { kind: "separator" },
      {
        label: "Remove",
        hint:
          list.length === 1 ? "the last step would leave the animation empty" : (why ?? undefined),
        disabled: list.length === 1 || !!why,
        danger: true,
        run: at(list.filter((_, k) => k !== j)),
      },
    ]);
  }

  /** One animation's verbs, on its name. The order-level edits live here because
   *  the bar can say "which frames" and not "in what order". */
  function laneMenu(e: MouseEvent, name: string, list: number[]) {
    const why = readOnly();
    const at = lanes.findIndex(([n]) => n === name);
    const playing = editor.animation === name && editor.playing;
    openMenu(e, name, [
      {
        label: playing ? "Stop" : list.length > 1 ? "Play" : "Show",
        hint: list.length > 1 ? undefined : "one frame",
        run: () => toggleRun(name),
      },
      { label: "Rename…", disabled: !!why, run: () => void rename(name) },
      { kind: "separator" },
      {
        label: "Reverse",
        hint: why ?? (list.length > 1 ? undefined : "one frame"),
        disabled: !!why || list.length < 2,
        run: () => setAnimationFrames(name, [...list].reverse()),
      },
      {
        label: `Hold frame ${editor.frame + 1}`,
        hint: why ?? undefined,
        disabled: !!why,
        run: () => appendToAnimation(name, editor.frame),
      },
      {
        label: "Every frame",
        disabled: !!why,
        run: () =>
          setAnimationFrames(
            name,
            frames.map((_, i) => i),
          ),
      },
      { kind: "separator" },
      { label: "Move up", disabled: at <= 0 || !!why, run: () => moveAnimation(name, at - 1) },
      {
        label: "Move down",
        disabled: at >= lanes.length - 1 || !!why,
        run: () => moveAnimation(name, at + 1),
      },
      { kind: "separator" },
      { label: "Remove", danger: true, disabled: !!why, run: () => removeAnimation(name) },
    ]);
  }
</script>

<!-- A column panel, not a row: the timeline is the whole of the dock now, and a
     row header would push the strip 9rem right of the name gutter that already
     sits at its left. -->
<Panel id="frames" title="Frames" badge={`${where} · ${frames.length}`}>
  <div class="timeline" bind:this={strip} style:--cols={frames.length}>
    <!-- The gutter's ground, down every row: what scrolls under it is hidden,
         including the rows with no name of their own. -->
    <div class="ground" style:grid-row={`1 / ${afterLanes + 1}`} aria-hidden="true"></div>
    <!-- And the frames' ground, along their row: what scrolls up under them is hidden. -->
    <div class="top" aria-hidden="true"></div>
    <!-- The frame verbs, in the gutter beside the strip they act on. Not in the
         panel header: the dock is the width of the window, and `margin-left:auto`
         parked them a screen away from the thumbnails. -->
    <div class="tools">
      <!-- The way into the play mode. It runs on the CANVAS — the strip's own job
           is to say which frame is up, which it does by following the head. -->
      <IconButton size="sm" label="Back to the first frame" onclick={rewind}>
        <SkipBack size={13} />
      </IconButton>
      <IconButton
        size="sm"
        active={editor.playing}
        disabled={!!noPlay(node)}
        label={editor.playing ? "Stop" : "Play"}
        hint={noPlay(node) ? `Nothing to play: ${noPlay(node)}` : "Play on the canvas (P)"}
        onclick={() => setPlaying(!editor.playing)}
      >
        {#if editor.playing}<Pause size={13} />{:else}<Play size={13} />{/if}
      </IconButton>
      <IconButton
        size="sm"
        active={editor.onion}
        label="Onion skin"
        hint="The frame before, faint (N)"
        onclick={() => (editor.onion = !editor.onion)}
      >
        <Eclipse size={13} />
      </IconButton>
      <IconButton size="sm" label="Add a blank frame after this one" onclick={() => addFrame()}>
        <Plus size={13} />
      </IconButton>
      <IconButton size="sm" label="Duplicate this frame" onclick={() => duplicateFrame()}>
        <Copy size={13} />
      </IconButton>
      <IconButton
        size="sm"
        danger
        label="Remove this frame"
        disabled={frames.length < 2}
        onclick={() => removeFrame()}
      >
        <Trash size={13} />
      </IconButton>
    </div>

    <!-- The frames themselves, one per column. Everything below lines up with
         these, which is the whole point of the arrangement. -->
    {#each frames as _, i (i)}
      {const mark = $derived(marks("frame", i))}
      <!-- The whole thumbnail is the drag: the browser picks it up, draws it
           under the cursor and cancels on Escape, and the click inside it still
           selects the frame, because that is what `draggable` is for. -->
      <div
        class={[
          "frame",
          {
            on: i === editor.frame,
            playing: editor.playing && i === playFrame,
            linked: linked === i,
            turned: turning.marked.includes(i),
            lifted: mark.lifted,
            dropbefore: mark.before,
            dropafter: mark.after,
          },
        ]}
        style:grid-column={i + 2}
        draggable={frames.length > 1}
        oncontextmenu={(e) => frameMenu(e, i)}
        ondragstart={(e) => liftFrame(e, i)}
        ondragover={(e) => dragOver(e, "frame", i)}
        ondragleave={() => (over?.where === "frame" && over.at === i ? (over = null) : null)}
        ondrop={(e) => drop(e)}
        ondragend={endDrag}
        role="presentation"
      >
        <!-- While a turn is open, picking a frame moves the SESSION to it: the
             mode owns the surface, and a bare frame change would leave one
             frame's preview drawn over another's art. -->
        <button
          class="pick"
          onclick={() => (turning.on ? turnFrame(i) : (editor.frame = i))}
          title={frames.length > 1 ? `Frame ${i + 1} — drag to reorder` : `Frame ${i + 1}`}
        >
          <!-- The whole subject at this frame, parts and all, as every tool with
               layers or bones shows it: a deer whose legs are parts is a deer
               in the strip, not a body on a row of empty frames. -->
          <Thumbnail
            {node}
            frame={i}
            variant={editor.variant}
            assembly={!!node.parts?.length}
            base={editor.path}
            height="3.2rem"
          />
        </button>
      </div>
    {/each}

    {#if tracks.length}
      <button
        class="name trackhead"
        style:grid-row={2}
        aria-expanded={tracksOpen}
        title={tracksOpen ? "Fold the parts" : "What each part shows at each frame"}
        onclick={() => toggleFold(FOLD)}
      >
        {#if tracksOpen}<ChevronDown size={12} />{:else}<ChevronRight size={12} />{/if}
        <span class="label">parts</span>
        <span class="count">{tracks.length}</span>
      </button>
      {#if tracksOpen}
        {#each tracks as t, r (pathKey(t.path))}
          {const row = $derived(3 + r)}
          {const name = $derived(t.path.at(-1))}
          <div
            class={["name track", { on: pathKey(t.path) === pathKey(editor.path) }]}
            style:grid-row={row}
            style:padding-left={`${0.4 + t.depth * 0.6}rem`}
            title={t.path.join("/")}
            oncontextmenu={(e) => openMenu(e, t.path.join("/"), partItems(t.path, files))}
            role="presentation"
          >
            <span class="label">{name}</span>
          </div>
          {#each frames as _, i (i)}
            <!-- What this part shows while the strip is at frame i: the same
                 rule the canvas draws by, asked for this column. A number only
                 when it is not the column's own frame — a hold, a shorter
                 strip, a run in another order. -->
            {const f = $derived(t.node ? frameOf(t.path, t.node, i, stepOf(i)) : 0)}
            <button
              class={["cel", { on: i === editor.frame, hidden: !!editor.hidden[pathKey(t.path)] }]}
              style:grid-column={i + 2}
              style:grid-row={row}
              title={(t.borrowed ? `${name} borrows another sprite` : `${name}, frame ${f + 1}`) +
                ". Right-click to show another"}
              onpointerenter={() => (linked = i)}
              onpointerleave={() => (linked === i ? (linked = null) : null)}
              onclick={() => drawCel(t, f)}
              oncontextmenu={(e) => celMenu(e, t, i, f)}
            >
              {#if t.node}
                <Thumbnail
                  node={t.node}
                  frame={f}
                  variant={editor.variant}
                  assembly={!!t.node.parts?.length}
                  base={t.path}
                  height="1.5rem"
                />
                {#if f !== i}<span class="celno">{f + 1}</span>{/if}
              {/if}
            </button>
          {/each}
        {/each}
      {/if}
    {/if}

    {#each lanes as [name, list], lane (name)}
      {const run = $derived(runOf(name, list))}
      {const row = $derived(laneRows[lane])}
      {const playing = $derived(editor.animation === name && editor.playing)}
      {const numbered = $derived(!ascending(run))}
      <!-- The name, in the gutter: it stays put while the frames scroll, and a
           long one does not have to fit inside a three-frame bar. -->
      <div
        class={["name", { on: editor.animation === name }]}
        style:grid-row={row}
        oncontextmenu={(e) => laneMenu(e, name, list)}
        role="presentation"
      >
        <IconButton
          size="sm"
          active={playing}
          label={playing ? `Stop ${name}` : list.length > 1 ? `Play ${name}` : `Show ${name}`}
          onclick={() => toggleRun(name)}
        >
          {#if playing}<Pause size={11} />{:else}<Play size={11} />{/if}
        </IconButton>
        <!-- Click picks the animation, double-click renames it: the deeper
             action behind the double, where the obvious one is the single. -->
        <button
          class="label"
          onclick={() => (editor.animation = name)}
          ondblclick={() => void rename(name)}
          title="Click to edit the steps, double-click to rename"
        >
          {name}
        </button>
        <span class="count">{list.length}</span>
      </div>

      {#each frames as _, i (i)}
        {const at = $derived(run.filter((f) => f === i))}
        {const held = $derived(at.length > 1)}
        <button
          class={[
            "cell",
            {
              in: at.length > 0,
              head: playing && playFrame === i,
              sweeping: sweep?.name === name && sweep.moved,
            },
          ]}
          style:grid-column={i + 2}
          style:grid-row={row}
          aria-label={at.length
            ? `Take frame ${i + 1} out of ${name}`
            : `Put frame ${i + 1} in ${name}`}
          title={at.length
            ? `Frame ${i + 1}${held ? ` ×${at.length}` : ""} — click to take it out, drag for a run`
            : `Click to put frame ${i + 1} in, drag for a run`}
          onpointerdown={(e) => sweepDown(e, name, i)}
          onpointerenter={() => sweepOver(name, i)}
          onpointerup={() => sweepUp(name, list)}
          onpointercancel={() => (sweep = null)}
          oncontextmenu={(e) => laneMenu(e, name, list)}
        >
          {#if at.length && (numbered || held)}
            <span class="ord">
              {run
                .map((f, j) => (f === i ? j + 1 : null))
                .filter((j) => j !== null)
                .join(" ")}
            </span>
          {/if}
        </button>
      {/each}

      {#if sequenced(name, list)}
        <!-- The run in playing ORDER, which the bar above cannot say: a reversal
             and a hold are both "these frames" and differ only in sequence.
             Under the bar rather than instead of it — the bar answers which
             frames, this answers in what order. -->
        <div class="seq" style:grid-row={row + 1} role="list">
          {#each list as f, j (j)}
            {const mark = $derived(marks("step", j, name))}
            <button
              class={[
                "step",
                {
                  lifted: mark.lifted,
                  dropbefore: mark.before,
                  dropafter: mark.after,
                  head: playing && editor.playhead % list.length === j,
                },
              ]}
              title={`Step ${j + 1}, frame ${f + 1} — drag to reorder`}
              draggable="true"
              ondragstart={(e) => liftStep(e, name, j)}
              ondragover={(e) => dragOver(e, "step", j, name)}
              ondragleave={() =>
                over?.where === "step" && over.name === name && over.at === j
                  ? (over = null)
                  : null}
              ondrop={(e) => drop(e, list)}
              ondragend={endDrag}
              onpointerenter={() => (linked = f)}
              onpointerleave={() => (linked === f ? (linked = null) : null)}
              onclick={() => (editor.frame = f)}
              oncontextmenu={(e) => stepMenu(e, name, list, j)}
            >
              {f + 1}
            </button>
          {/each}
        </div>
      {/if}
    {/each}

    <!-- Under the lanes, in the gutter, where the next one will appear. -->
    <button
      class="add"
      style:grid-row={afterLanes}
      title={`New animation, from frame ${editor.frame + 1}`}
      onclick={() => addAnimation(nextName())}
    >
      <Plus size={11} /> animation
    </button>
  </div>
</Panel>

<style>
  .timeline {
    display: grid;
    /* The gutter, then one track per frame. Fixed tracks, so a lane cell sits
       exactly under the thumbnail it is about. The gutter is as wide as the six
       frame verbs in a row: wrapping one of them onto a line of its own reads as
       a group nobody arranged. */
    grid-template-columns: 11rem repeat(var(--cols), 4.4rem);
    align-items: stretch;
    gap: 0.2rem 0.35rem;
    padding-bottom: 0.2rem;
    align-content: start;
    overflow: auto;
    min-width: 0;
    scrollbar-width: thin;
    scrollbar-color: var(--halo-border) transparent;
  }
  /* The frames stay in sight over their parts and lanes, which are read against them. */
  .frame,
  .top {
    position: sticky;
    top: 0;
    z-index: 1;
    grid-row: 1;
  }
  .top {
    grid-column: 2 / -1;
    background: var(--halo-bg-light);
  }
  .frame {
    display: grid;
    padding: 0.2rem;
    border: 1px solid var(--halo-border);
    border-radius: 5px;
    background: var(--halo-bg-main);
  }
  .frame.on {
    border-color: var(--halo-accent);
  }
  /* The one being carried goes quiet; the browser is already drawing it under
     the cursor, and two copies of it is one too many. */
  .frame.lifted,
  .step.lifted {
    opacity: 0.35;
  }
  /* The edge the drop lands against, in `../nib`'s words — dropbefore and
     dropafter — but drawn OUTSIDE the box rather than inset as nib draws it: a
     layer row is mostly text on its own ground, where a thumbnail is opaque art
     to within 3px of its border and swallows an inset bar whole. */
  .frame.dropbefore,
  .step.dropbefore {
    box-shadow: -4px 0 0 0 var(--halo-accent);
  }
  .frame.dropafter,
  .step.dropafter {
    box-shadow: 4px 0 0 0 var(--halo-accent);
  }
  /* The play head marks the NUMBER, not a second ring on the box — accent on
     the frame border already means selected, and one word per meaning. */
  /* The play head, as a mark on the art rather than a number: a dot in the
     corner where the number used to be. Accent on the border already means
     SELECTED, and the two are often different frames. */
  .frame.playing::after {
    content: "";
    position: absolute;
    left: 0.35rem;
    top: 0.35rem;
    width: 0.3rem;
    height: 0.3rem;
    border-radius: 50%;
    background: var(--halo-accent);
    box-shadow: 0 0 0 2px var(--halo-bg-main);
  }
  /* The frame a hovered step names. Quieter than selection, because it is the
     pointer asking a question rather than the document answering one. */
  .frame.linked {
    border-color: var(--halo-accent);
    background: var(--halo-accent-soft);
  }
  /* A frame this turn session has given an angle to. Dashed, because it is not
     yet its own — nothing is written until Apply, and cancelling takes them all
     back together. */
  .frame.turned {
    border-style: dashed;
    border-color: var(--halo-accent);
  }
  .pick {
    display: block;
    padding: 0;
    background: var(--ground);
    border: 0;
    border-radius: 3px;
    cursor: pointer;
    overflow: hidden;
  }
  /* The gutter sticks, so scrolling a long strip never leaves a row of bars
     with no names on it. */
  .tools,
  .name,
  .add {
    grid-column: 1;
    position: sticky;
    left: 0;
    z-index: 3;
    background: var(--halo-bg-light);
  }
  /* What hides the strip as it scrolls under the gutter, as one opaque column
     behind every row. The names alone left holes: the steps' rows have no name
     of their own, a picked name is tinted rather than opaque, and the column
     gap beside the gutter belongs to no cell — each showed cells, chips and
     thumbnails sliding past. It reaches across that gap for the last reason. */
  .ground {
    grid-column: 1;
    position: sticky;
    left: 0;
    z-index: 2;
    width: calc(100% + 0.35rem);
    background: var(--halo-bg-light);
  }
  /* Two rows of three in the gutter's 9rem, beside the thumbnails they act on. */
  .tools {
    grid-row: 1;
    top: 0;
    z-index: 4;
    display: flex;
    flex-wrap: wrap;
    align-content: center;
    align-items: center;
    gap: 0.1rem;
    padding-right: 0.3rem;
  }
  .name {
    display: flex;
    align-items: center;
    gap: 0.2rem;
    min-width: 0;
    padding-right: 0.3rem;
    border-radius: 4px;
  }
  .name.on {
    background: var(--halo-accent-soft);
  }
  .label {
    flex: 1;
    min-width: 0;
    background: none;
    border: 0;
    padding: 0;
    color: var(--halo-text-main);
    font: inherit;
    font-size: 0.75rem;
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: text;
  }
  .label:hover {
    color: var(--halo-accent);
  }
  .count {
    font-size: 0.65rem;
    color: var(--halo-text-light);
    font-variant-numeric: tabular-nums;
  }
  /* The tracks' heading: a fold, in the gutter, lettered like the dock's own. */
  .trackhead {
    border: 0;
    color: var(--halo-text-muted);
    font: inherit;
    cursor: pointer;
  }
  .trackhead .label {
    font-size: 0.68rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: inherit;
    cursor: pointer;
  }
  .track .label {
    cursor: default;
  }
  /* A part at one frame: the picture, on the same dark ground as the strip's. */
  .cel {
    position: relative;
    display: grid;
    place-items: center;
    padding: 1px;
    border: 1px solid transparent;
    border-radius: 3px;
    background: var(--ground);
    cursor: pointer;
  }
  .cel:hover {
    border-color: var(--halo-border);
  }
  .cel.on {
    border-color: var(--halo-accent);
  }
  .cel.hidden {
    opacity: 0.35;
  }
  .celno {
    position: absolute;
    right: 0.15rem;
    bottom: 0.05rem;
    font-size: 0.55rem;
    font-variant-numeric: tabular-nums;
    color: var(--halo-accent);
    pointer-events: none;
  }
  /* A cell of the bar. Empty cells are the ground the bar is drawn on, so a gap
     in a run reads as a hole rather than as the bar stopping. */
  .cell {
    min-height: 1.1rem;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 3px;
    background: var(--halo-bg-main);
    color: var(--halo-text-light);
    font: inherit;
    font-size: 0.6rem;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }
  .cell:hover {
    border-color: var(--halo-border);
  }
  .cell.in {
    background: var(--halo-accent-soft);
    border-color: var(--halo-accent);
    color: var(--halo-accent);
  }
  /* Where the play head is, on the bar that is playing. */
  .cell.head {
    background: var(--halo-accent);
    color: var(--halo-bg-main);
  }
  .cell.sweeping {
    cursor: ew-resize;
  }
  .ord {
    pointer-events: none;
  }
  /* The run in order, under the bar it belongs to. It spans every frame column
     but is a row of its own steps, because the steps are not frames — two of
     them can name one frame, and that is what a hold IS. */
  /* Pinned beside the gutter as the strip scrolls: steps are an ORDER, not
     columns, so nothing lines them up with the frames, and scrolling them out of
     sight under the gutter only hid the run. As wide as its chips, or sticky has
     no room to move. */
  .seq {
    grid-column: 2 / -1;
    justify-self: start;
    position: sticky;
    left: calc(11rem + 0.35rem);
    display: flex;
    align-items: center;
    gap: 0.15rem;
    padding: 0.1rem 0;
    min-width: 0;
  }
  .step {
    flex: none;
    min-width: 1.3rem;
    padding: 0.05rem 0.25rem;
    border: 1px solid var(--halo-border);
    border-radius: 3px;
    background: var(--halo-bg-main);
    color: var(--halo-text-muted);
    font: inherit;
    font-size: 0.65rem;
    font-variant-numeric: tabular-nums;
    cursor: grab;
    /* Same reason as the frame grip: a press-and-move on a button is a native
       element drag in Safari unless it is told not to be. */
    -webkit-user-drag: none;
    touch-action: none;
  }
  .step:hover {
    border-color: var(--halo-accent);
    color: var(--halo-accent);
  }
  .step:active {
    cursor: grabbing;
  }
  .step.head {
    background: var(--halo-accent);
    border-color: var(--halo-accent);
    color: var(--halo-bg-main);
  }
  .add {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.15rem 0.3rem;
    border: 1px dashed var(--halo-border);
    border-radius: 4px;
    color: var(--halo-text-muted);
    font: inherit;
    font-size: 0.7rem;
    cursor: pointer;
  }
  .add:hover {
    border-color: var(--halo-accent);
    color: var(--halo-accent);
  }
</style>
