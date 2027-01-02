<script lang="ts">
  // The sprite editor: a dev tool for the character-grid sprites the scene's
  // visualisers draw from (packages/player/src/sprites/*.json).
  //
  // Not a shipped app — it is the other half of the sprite format. Point it at
  // the repo's sprites folder once and Save writes the file the visualiser
  // imports, so the loop is draw → save → look at the running scene.
  import "./backdrop.css";
  import "./halo.css";

  import CircleHelp from "@lucide/svelte/icons/circle-help";
  import PanelBottom from "@lucide/svelte/icons/panel-bottom";
  import PanelLeft from "@lucide/svelte/icons/panel-left";
  import PanelRight from "@lucide/svelte/icons/panel-right";
  import SettingsIcon from "@lucide/svelte/icons/settings";
  import {
    cloneSprite,
    fileIn,
    folderOf,
    opposite,
    type SpriteFile,
    toJson,
    usedFile,
    validateSprite,
  } from "dab-core";
  import { onMount, untrack } from "svelte";

  import AddPartDialog from "./lib/AddPartDialog.svelte";
  import AskDialog from "./lib/AskDialog.svelte";
  import Canvas from "./lib/Canvas.svelte";
  import ContextMenu from "./lib/ContextMenu.svelte";
  import DepthBar from "./lib/DepthBar.svelte";
  import { ask, confirmed, dialog } from "./lib/dialog.svelte";
  import DockEdge from "./lib/DockEdge.svelte";
  import {
    beginDraft,
    draftChanged,
    drafts,
    draftsNow,
    dropDraft,
    keepOpenDraft,
    markOpen,
    openDraft,
    openId,
  } from "./lib/drafts.svelte";
  import {
    activeNode,
    adoptFromDisk,
    applyTurn,
    asFiled,
    bodyPath,
    cancelPaste,
    cancelTurn,
    clearMarks,
    clearSelection,
    copySelection,
    cutSelection,
    decalsNow,
    deleteSelection,
    drawDecals,
    dropPaste,
    editor,
    endPerspective,
    flattenedNode,
    gesture,
    handVariant,
    hasSelection,
    history,
    holdingWork,
    inDepth,
    letGoOfDecals,
    loadSprite,
    looksApart,
    marks,
    newSprite,
    nextSide,
    nodeName,
    nudgePart,
    nudgeSelection,
    pasteClipboard,
    pasteFloating,
    perspective,
    pickedPaths,
    putBack,
    redoEdit,
    removePickedParts,
    resetMarks,
    restoreMarks,
    selectAll,
    selectHere,
    selectNode,
    setBrush,
    setPlaying,
    setTool,
    setTurn,
    sheet,
    spriteFromPart,
    stepBrush,
    stepSlice,
    swapInks,
    toggleMirror,
    toggleThrough,
    type Tool,
    TOOLS,
    turning,
    turnTo,
    undoEdit,
    unturnable,
    usedBy,
    usePartInstead,
  } from "./lib/editor.svelte";
  import { EXAMPLE_SHEET, exampleCar } from "./lib/examples";
  import ExportDialog from "./lib/ExportDialog.svelte";
  import {
    Away,
    canWriteToDisk,
    Conflict,
    deleteFromFolder,
    downloadSprite,
    dropFolder,
    ensureWritable,
    type Entry,
    type Folder,
    folderTyped,
    isWritable,
    listSprites,
    pickFolder,
    readDroppedFiles,
    restoreFolder,
    saveSprite,
    saveToFolder,
    servedFolder,
    takeVersion,
    watchFolder,
  } from "./lib/files";
  import Frames from "./lib/Frames.svelte";
  import HelpDialog from "./lib/HelpDialog.svelte";
  import { forgetLent, toolKeyUp, toolTaken } from "./lib/hold";
  import IconButton from "./lib/IconButton.svelte";
  import Inspector from "./lib/Inspector.svelte";
  import LevelDialog from "./lib/LevelDialog.svelte";
  import { typing } from "./lib/menu.svelte";
  import MirrorDialog from "./lib/MirrorDialog.svelte";
  import Navigator from "./lib/Navigator.svelte";
  import { closeLevelDialog, levelDialog } from "./lib/newlevel.svelte";
  import NewSpriteDialog from "./lib/NewSpriteDialog.svelte";
  import Palette from "./lib/Palette.svelte";
  import {
    panels,
    setUnderlay,
    showing,
    toggleRegion,
    type Underlay,
    UNDERLAYS,
  } from "./lib/panels.svelte";
  import { closePartDialog, partDialog } from "./lib/partdialog.svelte";
  import { endPeek, peekKeyUp, startPeek } from "./lib/peek.svelte";
  import {
    clearDraft,
    forgetSaved,
    keptMarks,
    keptMirrors,
    keptSides,
    recallDraft,
    recallDrafts,
    recallFile,
    recallPrefs,
    recallSaved,
    rememberDraft,
    rememberDrafts,
    rememberFile,
    rememberPrefs,
    rememberSaved,
    savedFile,
    savedHere,
  } from "./lib/persist";
  import { openResize, resizer } from "./lib/resize.svelte";
  import ResizeDialog from "./lib/ResizeDialog.svelte";
  import SegmentedControl from "./lib/SegmentedControl.svelte";
  import SettingsDialog from "./lib/SettingsDialog.svelte";
  import { face, fitView, isTurned, layNow, noBeside, zoomIn, zoomOut } from "./lib/space.svelte";
  import { backdrop, BACKDROPS, setBackdrop, type Theme, watchTheme } from "./lib/theme.svelte";
  import ToolRail from "./lib/ToolRail.svelte";
  import Voxels from "./lib/Voxels.svelte";

  let settingsOpen = $state(false);
  /** Captured before anything writes prefs: the one signal that this browser
   *  has never seen the app. Decides the help AND the example document. */
  const firstVisit = !recallPrefs().seenHelp;
  // The help opens itself exactly once — the standalone build has no README in
  // reach, and a blank canvas with nine icons explains nothing. Not over a
  // served folder: that is someone's project in their own dev server, and each
  // project is a new origin, so "once" would be once per project. Decided on
  // mount, once the folder is known.
  let helpOpen = $state(false);
  function closeHelp() {
    helpOpen = false;
    rememberPrefs({ seenHelp: true });
  }
  let folder = $state<Folder | null>(null);
  let entries = $state<Entry[]>([]);
  let problems = $state<{ file: string; errors: string[] }[]>([]);
  let dropping = $state(false);
  let making = $state(false);
  /** The folder a new sprite is asked for. */
  let makingIn = $state("");
  let exporting = $state(false);
  /** A remembered folder whose permission the browser dropped: it needs one
   *  click to come back, because requestPermission demands a user gesture. */
  let needsReconnect = $state(false);

  const say = (msg: string) => {
    editor.status = msg;
    editor.statusBad = false;
  };
  /** A refusal or a failure — same bar, error colour. */
  const sayBad = (msg: string) => {
    editor.status = msg;
    editor.statusBad = true;
  };
  /** A write that did not land. A served folder refuses a file that changed
   *  since it was listed, so the listing is read again. */
  async function writeFailed(e: unknown) {
    if (!(e instanceof Conflict)) return sayBad(`not written — ${(e as Error).message ?? e}`);
    await refresh().catch(() => {});
    sayBad(`not written — ${e.file} changed on disk; try again`);
  }

  // ---------- saving ----------
  //
  // A file in a served folder saves itself, a moment after it was last drawn on: every write there
  // quotes the version it replaces, so it can never write over someone else's. A folder on disk has
  // no versions and a download is a file each time, so those are saved when you say.

  /** How long after the last edit it saves itself, ms. */
  const PAUSE = 500;
  /** For the version of a file that has been deleted. */
  const GONE = "gone";

  /** Whether the dev server is gone: stopped, or serving another folder. */
  let away = $state(false);
  /** A version of the open file that is not what it was drawn on, and the document it was open as. */
  let inTheWay = $state<{ opened: number; version: string } | null>(null);
  const conflict = $derived(inTheWay?.opened === editor.opened ? inTheWay.version : null);
  /** The drawing that could not be saved: the next edit is another try. */
  let failed = $state.raw<SpriteFile | null>(null);
  /** Whether the open file has been written since it was opened here. */
  let written = $state(false);

  const savesItself = $derived(
    folder?.kind === "served" &&
      !away &&
      conflict === null &&
      !turning.on &&
      failed !== editor.sprite &&
      (!!editor.file || !!openDraft()),
  );
  /** Not in the middle of a stroke, or of a question about this very drawing. */
  const saveNow = $derived(savesItself && editor.dirty && !gesture.abort && !dialog.open);

  /** What the header says of the open sprite, where it saves itself. */
  const saveState = $derived.by(() => {
    if (folder?.kind !== "served") return null;
    if (editor.dirty && savesItself) return "Saving…";
    return editor.dirty || !editor.file || conflict !== null ? "Unsaved" : "Saved";
  });
  const saveHint = $derived.by(() => {
    if (saveState !== "Unsaved") return "It saves itself as you draw";
    if (away) return "The dev server is not running";
    if (conflict !== null) return `${editor.file} changed on disk: click to choose`;
    return "Click to save (⌘S)";
  });

  $effect(() => {
    void editor.sprite;
    if (!saveNow) return;
    const id = setTimeout(() => void autosave(), PAUSE);
    return () => clearTimeout(id);
  });

  /** Writes go one after another: each is based on the one before. */
  let last: Promise<unknown> = Promise.resolve();
  function inTurn<T>(run: () => Promise<T>): Promise<T> {
    const mine = last.then(run);
    last = mine.catch(() => {});
    return mine;
  }

  const blockedBy = (version: string | null | undefined) =>
    (inTheWay = { opened: editor.opened, version: version ?? GONE });

  /** The open file saved now if it is to save itself: on the pause, and before it is left. */
  async function autosave() {
    await last;
    if (!saveNow || !folder) return;
    const { sprite: drawn, file: before } = editor;
    try {
      const { file, removed } = await write(folder);
      if (removed) say(`renamed ${removed} → ${file}`);
      else if (!before) say(`saved ${file}`);
    } catch (e) {
      failed = drawn;
      // Away is said when it lasts longer than a restart.
      if (e instanceof Away) return;
      if (!(e instanceof Conflict)) return sayBad(`not saved — ${(e as Error).message}`);
      if (e.file !== before) return sayBad(`not saved — ${e.file} already exists`);
      blockedBy(e.current);
      sayBad(`${e.file} changed on disk — your edits are kept, and Save asks first`);
      await refresh().catch(() => {});
    }
  }

  /** What is drawn, into the file it is named for, `over` one that is another sprite's if so told.
   *  A rename MOVES: the new file is written, then the old one removed. Two files for one sprite
   *  leaves the folder lying about which is current. */
  function write(to: Folder, over = false): Promise<{ file: string; removed: string | null }> {
    return inTurn(async () => {
      const { sprite: drawn, file: from, opened } = editor;
      const sprite = asFiled();
      const into = here();
      const named = fileIn(into, sprite.name);
      if (named !== from && !over && entries.some((e) => e.file === named)) {
        throw new Conflict(named, to.kind === "served" ? (to.versions.get(named) ?? null) : null);
      }
      const saved = await saveSprite(to, sprite, from, into);
      // Unless another document has been opened meanwhile.
      if (editor.opened === opened) {
        editor.file = saved.file;
        if (editor.sprite === drawn) {
          editor.dirty = false;
          clearDraft();
        }
        inTheWay = null;
        failed = null;
        written = true;
        needsReconnect = false;
        // Remembered so the next save goes to the same place with no dialog —
        // including after a hot reload, which is most of them.
        rememberFile(saved.file);
        // A draft saved is a file now, listed as one.
        const filed = openId();
        if (filed) dropDraft(filed);
      }
      const at = entries.findIndex((e) => e.file === saved.file);
      if (at < 0 || saved.removed) await refresh();
      else {
        const version = to.kind === "served" ? to.versions.get(saved.file) : undefined;
        entries[at] = { file: saved.file, sprite: cloneSprite(sprite), version };
        sheet.byName[sprite.name] = entries[at].sprite;
      }
      return saved;
    });
  }

  /** What Revert would go back to, or null when there is nothing. Re-read on
   *  every change to the document, which is when it can have become nothing —
   *  New abandons the baseline along with the file. */
  const savedName = $derived.by(() => {
    void editor.sprite;
    if (conflict !== null && conflict !== GONE) return editor.file;
    return editor.dirty || (written && folder?.kind === "served") ? savedFile() : null;
  });

  async function openFolder() {
    try {
      const picked = await pickFolder();
      if (!picked) return;
      folder = picked;
      needsReconnect = false;
      await refresh();
      say(`${picked.name}: ${entries.length} sprites`);
    } catch {
      sayBad("folder not opened");
    }
  }

  let listing: Promise<void> | null = null;
  let listedNext: Promise<void> | null = null;
  /** The folder listed again. Asked for while it is being listed, it is listed once more after, for
   *  all who asked: a folder of a hundred sprites moved says two hundred changes at once. */
  function refresh(): Promise<void> {
    const begin = () => {
      const run = relist().finally(() => {
        if (listing === run) listing = null;
      });
      return (listing = run);
    };
    if (!listing) return listedNext ?? begin();
    return (listedNext ??= listing
      .catch(() => {})
      .then(() => {
        listedNext = null;
        return begin();
      }));
  }

  /** The folder listed again, and the open file followed if it is another version now. */
  async function relist() {
    if (!folder) return;
    const res = await listSprites(folder);
    entries = res.entries;
    problems = res.problems;
    resheet(here());
    const files = entries.map((e) => e.file);
    for (const kept of [keptMarks, keptMirrors, keptSides]) kept.follow(folderKey, files);
    // Not the first listing, which is what the open file is then taken from.
    if (!editor.file || !draftsBack) return;
    const { file } = editor;
    const based = res.before?.get(file);
    // Moved as it was, or changed as well: then it is new to the folder.
    const moved =
      based && !files.includes(file)
        ? (movedTo(file, (e) => e.version === based) ??
          movedTo(file, (e) => !res.before?.has(e.file)))
        : null;
    if (moved) {
      filedAs(moved.file);
      say(`${file} is ${moved.file} now`);
    }
    follow(editor.file, based);
  }

  const nameOf = (file: string) => file.replace(/^.*\//, "");
  /** Where a `file` no longer in the folder is now: the only sprite by its name that `is` it. */
  function movedTo(file: string, is: (e: Entry) => boolean): Entry | null {
    const found = entries.filter((e) => nameOf(e.file) === nameOf(file) && is(e));
    return found.length === 1 ? found[0] : null;
  }
  /** The folder what is open is in, or a draft is to go in. */
  const here = () => (editor.file ? folderOf(editor.file) : (openDraft()?.into ?? ""));
  const taken = (into: string, name: string) => entries.some((e) => e.file === fileIn(into, name));
  /** The folders there are to put a sprite in. */
  const folders = $derived(
    [...new Set(entries.map((e) => folderOf(e.file)))].filter(Boolean).sort(),
  );

  /** What a `use` part draws, to a sprite in folder `at`, as `usedFile` has it. Core has no folder,
   *  so the sheet is the editor's to keep — and it is already loaded, since the list parses every
   *  file. */
  function resheet(at: string) {
    const beside = (e: Entry) => folderOf(e.file) === at;
    const order = [...entries.filter((e) => !beside(e)).reverse(), ...entries.filter(beside)];
    sheet.byName = Object.fromEntries(order.map((e) => [e.sprite.name, e.sprite]));
  }

  /** The open document is the same file, elsewhere. */
  function filedAs(file: string) {
    const base = recallSaved();
    if (base && base.file === editor.file) rememberSaved(base.sprite, file);
    editor.file = file;
    rememberFile(file);
  }

  /**
   * The open file, listed again and `based` on what it was. A newer copy is taken as one undoable
   * step when nothing would be lost by it; held work is kept, still based on the version it started
   * from, so Save asks before writing over the newer one.
   */
  function follow(file: string, based: string | undefined) {
    if (folder?.kind !== "served") return;
    const now = folder.versions.get(file);
    if (now === based) return;
    // Its own save, listed before it has been answered, is no news either.
    const own = folder.writing.has(file);
    if (own || holdingWork()) {
      if (based) folder.versions.set(file, based);
      else folder.versions.delete(file);
      if (own || conflict === (now ?? GONE)) return;
      blockedBy(now);
      return sayBad(`${file} changed on disk — your edits are kept, and Save asks first`);
    }
    const entry = entries.find((e) => e.file === file);
    if (!now || !entry) {
      blockedBy(now);
      return sayBad(`${file} was deleted on disk — Save writes the file again`);
    }
    adoptFromDisk(cloneSprite(entry.sprite));
    inTheWay = null;
    written = true;
    clearDraft();
    say(`${file} changed on disk — reloaded; undo takes it back`);
  }

  // Kept for a mode or a float alone, with nothing unsaved, the newer copy is taken once it ends.
  $effect(() => {
    if (conflict !== null && !holdingWork()) void refresh().catch(() => {});
  });

  /** ⌘S and the header: into the folder, or a download without one. Asks before it writes over
   *  what is not this drawing's own. */
  async function save(over = false): Promise<void> {
    const errors = validateSprite(asFiled());
    if (errors.length) return sayBad(`not saved — ${errors[0]}`);
    if (folder && (await ensureWritable(folder))) {
      try {
        const { file, removed } = await write(folder, over);
        if (folder.kind !== "served") rememberSaved(asFiled(), file);
        return say(removed ? `renamed ${removed} → ${file}` : `saved ${file}`);
      } catch (e) {
        if (!(e instanceof Conflict)) return sayBad(`not saved — ${(e as Error).message}`);
        // Something else wrote the file since it was opened — the model, or
        // another tab — or the name is another sprite's.
        const why = `${e.file} ${e.file === editor.file ? "changed on disk" : "already exists"}`;
        const sure = await confirmed({
          title: why,
          note:
            "Overwriting loses the version on disk, and undo cannot bring it back." +
            (e.file === editor.file ? " Revert takes that one instead." : ""),
          confirm: "Overwrite",
          danger: true,
        });
        if (!sure) return sayBad(`not saved — ${why}`);
        takeVersion(folder, e);
        return save(true);
      }
    }
    downloadSprite(asFiled());
    editor.dirty = false;
    // Downloaded, a draft has a copy outside this tab: discarding it loses nothing.
    const draft = openDraft();
    if (draft) draft.changed = false;
    // A download is the last state that left this tab, so it is what Revert
    // comes back to — there is no folder to re-read it from.
    rememberSaved(asFiled(), editor.file);
    say(`downloaded ${editor.sprite.name}.json`);
  }

  /** Whether the open document may give way to another: what saves itself does so now, a draft is
   *  set aside in the list as it is, and unsaved changes to a file are discarded only if you say. */
  async function leaving(): Promise<boolean> {
    await autosave();
    if (openDraft()) {
      keepOpenDraft();
      return true;
    }
    return !editor.dirty || (await confirmed(discardSpec()));
  }

  async function open(entry: Entry) {
    if (!(await leaving())) return;
    // cloneSprite, not structuredClone: `entries` is $state, so everything in
    // it is a deep proxy, and structuredClone refuses a proxy outright
    // (DataCloneError). Copying field by field reads straight through it.
    // Cloned at all so editing the open sprite doesn't mutate the list entry —
    // the list is what "discard changes" would otherwise have to restore from.
    if (folderOf(entry.file) !== here()) resheet(folderOf(entry.file));
    loadSprite(cloneSprite(entry.sprite), entry.file);
    if (folder?.kind === "served" && entry.version) folder.versions.set(entry.file, entry.version);
    rememberFile(entry.file);
    clearDraft();
    rememberSaved(entry.sprite, entry.file);
    written = false;
    say(`opened ${entry.file}`);
  }

  /**
   * Open the example — scene's car — as an unsaved document.
   *
   * The sheet gains the example sprites so the wheel resolves; a real folder,
   * opened later, replaces the sheet wholesale, which is the right precedence:
   * your files outrank the demo.
   */
  async function openExample() {
    if (!(await leaving())) return;
    sheet.byName = { ...EXAMPLE_SHEET, ...sheet.byName };
    loadSprite(exampleCar(), null);
    forgetSaved();
    say("opened the example car");
  }

  const discardSpec = () => ({
    title: `Discard unsaved changes to ${editor.sprite.name}?`,
    note: "Undo cannot bring them back.",
    confirm: "Discard",
    danger: true,
  });

  /** The dialog for a new sprite, beside what is open unless a folder is named, with nothing left
   *  for it to warn about if it saves itself. */
  function startNew(into = here()) {
    makingIn = into;
    making = true;
    void autosave();
  }

  /** A new sprite, named and sized: a draft in the list until it is saved. The dialog has
   *  already asked about a file's unsaved changes; a draft open is kept. */
  async function makeSprite(name: string, w: number, h: number, into: string) {
    await autosave();
    keepOpenDraft();
    newSprite(name, w, h);
    // Never on disk, so nothing for Revert to go back to — and the last file's saved state is
    // emphatically not it.
    forgetSaved();
    clearDraft();
    rememberFile(null);
    beginDraft(false, into);
  }

  /** Open draft `id` where it was left. */
  async function openDraftById(id: string) {
    if (id === openId()) return;
    const d = drafts.list.find((x) => x.id === id);
    if (!d || !(await leaving())) return;
    loadSprite(cloneSprite(d.sprite), null);
    editor.dirty = d.changed;
    markOpen(id);
    forgetSaved();
    clearDraft();
    rememberFile(null);
    say(`${d.sprite.name} — not saved yet`);
  }

  /** Draft `id` thrown away: asked first only if it was drawn on, since an untouched one has
   *  nothing to lose. The open one gives way to the next draft, or the folder's first sprite,
   *  or the example. */
  async function discardDraft(id: string) {
    const d = drafts.list.find((x) => x.id === id);
    if (!d) return;
    const wasOpen = d.id === openId();
    const name = wasOpen ? editor.sprite.name : d.sprite.name;
    if (
      draftChanged(d) &&
      !(await confirmed({
        title: `Discard ${name}?`,
        note: "It was never saved, and undo cannot bring it back.",
        confirm: "Discard",
        danger: true,
      }))
    )
      return;
    dropDraft(id);
    say(`discarded ${name}`);
    if (!wasOpen) return;
    editor.dirty = false;
    clearDraft();
    const next = drafts.list.at(-1);
    if (next) return openDraftById(next.id);
    if (entries.length) return open(entries[0]);
    return openExample();
  }

  /**
   * Bake the assembly into a flat copy and open it — the door out of "rotate
   * the whole car": parts cannot turn together (a borrowed wheel is another
   * sprite's pixels, and every seam would halo), but a flat copy turns as one
   * grid. It opens unsaved so it works with no folder at all; ⌘S files it.
   */
  async function flatten() {
    const was = editor.sprite.name;
    let suggested = `${was} flat`;
    for (let i = 2; sheet.byName[suggested]; i++) suggested = `${was} flat ${i}`;
    const to = await ask({
      title: `Flatten ${was}`,
      label: "Name",
      value: suggested,
      note: `A new unsaved sprite, with the parts as they are posed now. ${was} stays as it is.`,
      confirm: "Flatten",
    });
    const name = to?.trim();
    if (!name) return;
    if (sheet.byName[name]) return sayBad(`${name} already exists`);
    const flat = flattenedNode(name);
    if (!flat) return sayBad("no parts to flatten");
    const into = here();
    if (!(await leaving())) return;
    loadSprite(flat.sprite, null);
    forgetSaved();
    clearDraft();
    editor.dirty = true;
    // Never saved, so a draft in the list until it is.
    beginDraft(true, into);
    say(
      `flattened ${was}${flat.added ? ` — ${flat.added} colour${flat.added > 1 ? "s" : ""} added` : ""}`,
    );
  }

  // ---------- the folder's verbs, from a sprite row's menu ----------
  //
  // Each acts on a CLOSED file: the open one is renamed in the Sprite panel and
  // saved from the header, and the menu says so instead of offering a second,
  // subtly different route to the same result.

  async function renameEntry(entry: Entry) {
    if (!folder) return;
    const borrowers = usedBy(entry.sprite.name);
    const to = await ask({
      title: `Rename ${entry.file}`,
      label: "Name",
      value: entry.sprite.name,
      note: borrowers.length
        ? `${borrowers.join(", ")} draw${borrowers.length === 1 ? "s" : ""} it by name, and will draw nothing until pointed at the new one.`
        : undefined,
      confirm: "Rename",
    });
    const name = to?.trim();
    if (!name || name === entry.sprite.name) return;
    if (taken(folderOf(entry.file), name)) return sayBad(`${name} already exists`);
    if (!(await ensureWritable(folder))) return sayBad("permission refused");
    try {
      const moved = await saveSprite(folder, { ...cloneSprite(entry.sprite), name }, entry.file);
      await refresh();
      say(`renamed ${entry.file} → ${moved.file}`);
    } catch (e) {
      await writeFailed(e);
    }
  }

  /** A file put in another of the folder's folders: a closed one, or the open one, which goes on
   *  being drawn there. */
  async function moveEntry(entry: Entry) {
    if (!folder) return;
    const from = folderOf(entry.file);
    const to = await ask({
      title: `Move ${entry.sprite.name}`,
      label: "Folder",
      value: from,
      placeholder: folder.name,
      folders: { there: folders, top: folder.name },
      note: "Type a name for a new folder. Code that reads the file by its path has to follow.",
      confirm: "Move",
    });
    if (to === null) return;
    const into = folderTyped(to, folders);
    if (into === null) return sayBad(`${to} cannot be a folder`);
    if (into === from) return;
    if (!(await ensureWritable(folder))) return sayBad("permission refused");
    const open = entry.file === editor.file;
    if (open) await autosave();
    if (open && conflict !== null) return sayBad(`not moved — ${entry.file} changed on disk`);
    // Saving may have renamed it.
    const file = open && editor.file ? editor.file : entry.file;
    const sprite = entries.find((e) => e.file === file)?.sprite ?? entry.sprite;
    if (taken(into, sprite.name)) return sayBad(`${fileIn(into, sprite.name)} already exists`);
    try {
      const moved = await inTurn(async () => {
        const saved = await saveSprite(folder as Folder, cloneSprite(sprite), file, into);
        if (editor.file === file) filedAs(saved.file);
        return saved;
      });
      await refresh();
      if (moved.removed) say(`moved ${file} → ${moved.file}`);
      else sayBad(`${moved.file} written, but ${file} is still there`);
    } catch (e) {
      await writeFailed(e);
    }
  }

  async function duplicateEntry(entry: Entry) {
    if (!folder || !(await ensureWritable(folder)))
      return sayBad("duplicate needs a writable folder");
    const into = folderOf(entry.file);
    let name = `${entry.sprite.name} 2`;
    for (let i = 3; taken(into, name); i++) name = `${entry.sprite.name} ${i}`;
    try {
      const file = await saveToFolder(folder, { ...cloneSprite(entry.sprite), name }, into);
      await refresh();
      say(`duplicated to ${file}`);
    } catch (e) {
      await writeFailed(e);
    }
  }

  /** Disconnect from the folder. Files untouched; the handle and the listing
   *  go, which was previously possible only through devtools. */
  async function forgetFolder() {
    await dropFolder();
    folder = null;
    entries = [];
    problems = [];
    sheet.byName = {};
    needsReconnect = false;
    say("folder forgotten — files untouched");
  }

  async function deleteEntry(entry: Entry) {
    if (!folder) return;
    const borrowers = usedBy(entry.sprite.name);
    const sure = await confirmed({
      title: `Delete ${entry.file}?`,
      note: borrowers.length
        ? `${borrowers.join(", ")} draw${borrowers.length === 1 ? "s" : ""} it, and will draw nothing. This cannot be undone.`
        : "This cannot be undone.",
      confirm: "Delete",
      danger: true,
    });
    if (!sure) return;
    if (!(await ensureWritable(folder))) return sayBad("permission refused");
    if (await deleteFromFolder(folder, entry.file)) {
      await refresh();
      say(`deleted ${entry.file}`);
    } else sayBad(`${entry.file} was not deleted`);
  }

  /**
   * Back to the file as it was opened, or as it was last saved where it does not save itself; with
   * a newer one on disk in the way, to that. One step, which undo takes back.
   *
   * The reason this exists rather than "just press undo": undo lives in memory,
   * so a reload comes back with the work restored and nothing behind it, and
   * would be the one gesture that commits a change you had not decided on.
   */
  function revert() {
    const theirs = conflict === null ? null : entries.find((e) => e.file === editor.file);
    if (theirs) {
      adoptFromDisk(cloneSprite(theirs.sprite));
      if (folder?.kind === "served" && theirs.version) {
        folder.versions.set(theirs.file, theirs.version);
      }
      inTheWay = null;
      clearDraft();
      return say(`${theirs.file} as it is on disk — undo brings your edits back`);
    }
    const base = recallSaved();
    if (!base) return sayBad("nothing saved to go back to");
    putBack(base.sprite);
    written = false;
    if (folder?.kind !== "served") {
      editor.file = base.file;
      editor.dirty = false;
      rememberFile(base.file);
      clearDraft();
    }
    say(`reverted to ${base.file ?? "the last saved state"} — undo takes it back`);
  }

  /** Open the sprite that a part borrows. */
  function onopensprite(name: string) {
    const file = usedFile(
      name,
      here(),
      entries.map((e) => e.file),
    );
    const entry = entries.find((e) => e.file === file);
    if (entry) open(entry);
    else say(`${name} is not in this folder`);
  }

  $effect(letGoOfDecals);

  /**
   * Promote a part into a sprite of its own, and point the part at it.
   *
   * The answer to "one wheel, placed twice": once it is a file, every further
   * copy of that part is a REFERENCE to the same drawing rather than a second
   * one to keep in step. Duplicating a `use` part gives you the other wheel.
   *
   * Only when the file actually lands. Without a folder to write to, replacing
   * the pixels with a name would point the part at nothing and lose the art.
   */
  async function detach(path: string[]) {
    const suggested = path[path.length - 1];
    const name = await ask({
      title: "Detach to sprite",
      label: "Name",
      value: suggested,
      note: "Saved as its own file, which this part and every copy of it then draw.",
      confirm: "Detach",
    });
    if (!name) return;
    if (taken(here(), name.trim())) return sayBad(`${name.trim()} already exists`);
    const sprite = spriteFromPart(path, name.trim());
    if (!sprite) return;
    if (!folder || !(await ensureWritable(folder))) {
      return sayBad("detach needs a folder to write the sprite into");
    }
    try {
      const file = await saveToFolder(folder, sprite, here());
      await refresh();
      usePartInstead(path, sprite.name);
      say(`${path.join("/")} now draws ${file}`);
    } catch (e) {
      await writeFailed(e);
    }
  }

  async function drop(e: DragEvent) {
    dropping = false;
    const files = e.dataTransfer?.files;
    if (!files?.length) return;
    const res = await readDroppedFiles(files);
    problems = res.problems;
    if (res.entries[0]) {
      if (!(await leaving())) return;
      // Beside a served folder it is a new sprite, not the file there by that name.
      const served = folder?.kind === "served";
      loadSprite(res.entries[0].sprite, served ? null : res.entries[0].file);
      if (served) {
        forgetSaved();
        beginDraft(true);
      }
      say(`opened ${res.entries[0].file}`);
    } else sayBad("no sprite in that drop");
  }

  /**
   * The browser's own menu, everywhere we do not have one.
   *
   * In a tool whose surface is a canvas and a set of panels, that menu offers
   * Back, Reload and Save Image As — none of which is ever what a right-click
   * here meant. Worse, it made right-click a coin toss: our menu on the things
   * that had one, the browser's on everything else, and no way to tell which
   * you were about to get.
   *
   * Text fields keep theirs. That is where the system clipboard, spellcheck and
   * the browser's own paste actually live, and none of those have an answer
   * here.
   */
  function contextmenu(e: MouseEvent) {
    if (!typing(e.target)) e.preventDefault();
  }

  function keydown(e: KeyboardEvent) {
    // A Mac says nothing of a letter let go while ⌘ is down.
    if (e.metaKey) endPeek();
    if (typing(e.target) && (e.target as HTMLInputElement).type !== "checkbox") return;
    // A dialog owns the keyboard outright. Each handles its own Escape/Enter and
    // stops propagation from inside its box — this is the backstop for a key
    // pressed while focus has wandered to the page, so `b` cannot switch tools
    // behind a veil.
    if (
      dialog.open ||
      resizer.open ||
      partDialog.open ||
      levelDialog.open ||
      making ||
      exporting ||
      settingsOpen ||
      helpOpen
    )
      return;
    // The one key that means "explain this app".
    if (e.key === "?") {
      helpOpen = true;
      return;
    }
    const meta = e.metaKey || e.ctrlKey;
    // A turn in progress answers first, and to the two keys every editor's
    // free-transform answers to. Nothing else should reach the tools: the
    // document on screen is a preview, and Escape's usual meaning here —
    // deselect — would strand it.
    if (turning.on) {
      if (e.key === "Enter") {
        e.preventDefault();
        applyTurn();
      } else if (e.key === "Escape") {
        e.preventDefault();
        cancelTurn();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        // A degree a press, ten with Shift — the fine end of the same dial.
        e.preventDefault();
        setTurn(turning.angle + (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 10 : 1));
      }
      return;
    }
    // The perspective brush owns the canvas too, but every click in it is
    // already a finished edit — so undo and save still answer, Escape or Enter
    // puts the brush down, and nothing else reaches the tools behind it.
    if (perspective.on) {
      if (e.key === "Escape" || e.key === "Enter") {
        e.preventDefault();
        endPerspective();
        return;
      }
      if (!meta || !["z", "s"].includes(e.key.toLowerCase())) return;
    }
    if (meta && e.key.toLowerCase() === "s") {
      e.preventDefault();
      void save();
      return;
    }
    if (meta && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) redoEdit();
      else undoEdit();
      return;
    }
    // The selection's clipboard is the editor's own, not the system one: what is
    // on it is a block of palette characters, which nothing outside this tool
    // would know what to do with.
    if (meta && e.key.toLowerCase() === "a") {
      e.preventDefault();
      selectAll();
      return;
    }
    if (meta && e.key.toLowerCase() === "c") {
      e.preventDefault();
      copySelection();
      return;
    }
    if (meta && e.key.toLowerCase() === "x") {
      e.preventDefault();
      cutSelection();
      return;
    }
    if (meta && e.key.toLowerCase() === "v") {
      e.preventDefault();
      pasteClipboard();
      return;
    }
    // Layout: the same keys every editor uses for the same three regions.
    if (meta && e.code === "KeyB") {
      e.preventDefault();
      toggleRegion(e.altKey ? "right" : "left");
      return;
    }
    if (meta && e.code === "KeyJ") {
      e.preventDefault();
      toggleRegion("dock");
      return;
    }
    if (meta) return;
    // The Escape ladder, one rung per press: abort the drag in progress, leave
    // the play mode, then cancel the floating paste (putting back what it
    // covered — the same CANCEL a turn answers with, where deselecting would
    // quietly bake it), then deselect. Escape never commits anything.
    if (e.key === "Escape") {
      if (gesture.abort) {
        gesture.abort();
        return;
      }
      if (editor.playing) {
        setPlaying(false);
        return;
      }
      // Drawn on in 3D, what is selected there goes first.
      if (isTurned() && !(layNow() && (pasteFloating() || hasSelection()))) {
        face(editor.side);
        return;
      }
      if (pasteFloating()) {
        cancelPaste();
        return;
      }
      // Several parts picked: back to the one selected, before letting go of
      // pixels — the narrower of two selections goes first.
      if (editor.picked.length > 1) {
        selectNode(editor.path);
        return;
      }
      clearSelection();
      return;
    }
    if (e.key === "Backspace" || e.key === "Delete") {
      // The selected thing: a block of pixels when one is marked, otherwise the
      // selected part under the Move tool. Both are one undo away.
      if (hasSelection()) {
        e.preventDefault();
        deleteSelection();
      } else if (editor.tool === "move" && pickedPaths().length) {
        e.preventDefault();
        removePickedParts();
      }
      return;
    }
    // A letter is a capital with Shift alone, so Caps Lock makes no other key of it.
    const key = e.key.length > 1 ? e.key : e.shiftKey ? e.key.toUpperCase() : e.key.toLowerCase();
    // Frame stepping that always works, whatever is selected — Aseprite's keys.
    if (e.key === ",") editor.frame = Math.max(0, editor.frame - 1);
    if (e.key === ".") editor.frame = Math.min(activeNode().frames.length - 1, editor.frame + 1);
    if (e.key === "<") stepSlice(-1);
    if (e.key === ">") stepSlice(1);
    if (key === "p") {
      setPlaying(!editor.playing);
      return;
    }
    if (key === "n") {
      editor.onion = !editor.onion;
      return;
    }
    if (key === "N" && inDepth()) {
      const why = noBeside();
      if (why) sayBad(why);
      else editor.neighbours = !editor.neighbours;
      return;
    }
    if (key === "M" && editor.sprite.slices?.length) {
      toggleThrough();
      return;
    }
    // By `code`, as ⌥ makes another character of the letter on a Mac.
    if (e.altKey && e.code === "KeyK") {
      e.preventDefault();
      const n = marks.list.length || marks.cleared.length;
      if (!n) return;
      const many = n === 1 ? "1 mark" : `${n} marks`;
      if (marks.list.length) {
        clearMarks();
        editor.status = `${many} cleared, ⌥K puts them back`;
      } else {
        restoreMarks();
        editor.status = `${many} put back`;
      }
      editor.statusBad = false;
      return;
    }
    if (key === "K") {
      marks.shown = !marks.shown;
      return;
    }
    if (key === "x") {
      swapInks();
      return;
    }
    if (key === "s") {
      toggleMirror();
      return;
    }
    if (key === "t" && inDepth()) {
      face(nextSide());
      return;
    }
    if (key === "T" && inDepth()) {
      face(opposite(editor.side));
      return;
    }
    if (key === "m") {
      const was = editor.tool;
      selectHere();
      if (!e.repeat) toolTaken(e.code, was);
      return;
    }
    if (key === "c" && !e.altKey) {
      const look = handVariant();
      if (looksApart()) startPeek(e.code);
      else if (!e.repeat) sayBad(look ? `${look} has the palette's colours` : "no variant shown");
      return;
    }
    if (key === "d") {
      drawDecals(!decalsNow());
      return;
    }
    const tool = TOOLS.find((x) => x.key === e.key.toLowerCase());
    if (tool) {
      const was = editor.tool;
      setTool(tool.id, !!tool.other && e.shiftKey);
      if (!e.repeat) toolTaken(e.code, was);
      return;
    }
    // The arrows move the thing in hand, whatever the tool: a marked block of pixels, or else
    // the picked parts.
    if (e.key.startsWith("Arrow")) {
      const step = e.shiftKey ? 10 : 1;
      // With ⌥, the parts in hand in depth, away and back.
      if (e.altKey && e.key !== "ArrowLeft" && e.key !== "ArrowRight") {
        if (!inDepth() || !pickedPaths().length) return;
        e.preventDefault();
        nudgePart(0, 0, e.key === "ArrowUp" ? step : -step);
        return;
      }
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      if (hasSelection()) {
        e.preventDefault();
        nudgeSelection(dx, dy);
        return;
      }
      if (pickedPaths().length) {
        e.preventDefault();
        nudgePart(dx, dy);
        return;
      }
      say(
        "nothing selected to move" +
          (activeNode().frames.length > 1 ? ", and frames step with , and ." : ""),
      );
      return;
    }
    // View keys, as in nib: 0 fits, +/− step the zoom.
    if (e.key === "0") fitView();
    else if (e.key === "+" || e.key === "=") zoomIn();
    else if (e.key === "-" || e.key === "_") zoomOut();
    // By `code` too: a Nordic keyboard has other letters where the brackets are.
    else if (e.key === "[" || e.code === "BracketLeft") stepBrush(-1);
    else if (e.key === "]" || e.code === "BracketRight") stepBrush(1);
  }

  function keyup(e: KeyboardEvent) {
    peekKeyUp(e);
    toolKeyUp(e.code, !!gesture.abort);
  }

  function blur() {
    endPeek();
    forgetLent();
  }

  /**
   * Come back where we left off.
   *
   * The dev server reloads the page on every source edit, so "where we left
   * off" is a state this tool is in constantly. Order matters: the folder comes
   * back first (silently, if the browser kept the grant), then the file that was
   * open, and any unsaved draft wins over the saved copy of the same file.
   */
  // The desk comes back before the drawing: tool, toggles, speeds.
  const prefs = recallPrefs();
  if (prefs.tool && TOOLS.some((t) => t.id === prefs.tool)) editor.tool = prefs.tool as Tool;
  if (prefs.onion !== undefined) editor.onion = prefs.onion;
  if (prefs.neighbours !== undefined) editor.neighbours = prefs.neighbours;
  if (prefs.through !== undefined) editor.through = prefs.through;
  if (prefs.grid !== undefined) editor.grid = prefs.grid;
  if (prefs.tile !== undefined) editor.tile = prefs.tile;
  if (prefs.fps) editor.fps = prefs.fps;
  for (const t of TOOLS) {
    if (prefs.other?.[t.id]) editor.other[t.id] = !!t.other;
    setBrush(t.id, prefs.brush?.[t.id] ?? 1);
  }
  editor.pixelPerfect = !!prefs.pixelPerfect;
  editor.rightDraws = !!prefs.rightDraws;

  // And it is remembered as it changes — cheap enough to write on every change,
  // and a blob nobody parses on a hot path.
  $effect(() => {
    rememberPrefs({
      tool: editor.tool,
      onion: editor.onion,
      neighbours: editor.neighbours,
      through: editor.through,
      grid: editor.grid,
      tile: editor.tile,
      fps: editor.fps,
      brush: { ...editor.brush },
      other: { ...editor.other },
      pixelPerfect: editor.pixelPerfect,
      rightDraws: editor.rightDraws,
    });
  });

  $effect(() => watchTheme());

  onMount(async () => {
    // A folder the dev server serves outranks one remembered in this browser:
    // it is the project this page was opened from.
    const saved = (await servedFolder()) ?? (await restoreFolder());
    if (saved) {
      if (await isWritable(saved)) {
        folder = saved;
        await refresh();
        const want = recallFile();
        const entry = want
          ? (entries.find((e) => e.file === want) ?? movedTo(want, () => true))
          : null;
        if (entry) {
          rememberFile(entry.file);
          resheet(folderOf(entry.file));
          loadSprite(cloneSprite(entry.sprite), entry.file);
          // Reloaded, Revert still goes back to before what this tab has saved by itself.
          const opened = saved.kind === "served" && savedHere(entry.file) ? recallSaved() : null;
          written = !!opened && toJson(opened.sprite) !== toJson(entry.sprite);
          if (!opened) rememberSaved(entry.sprite, entry.file);
        }
        say(`${saved.name}: ${entries.length} sprites`);
      } else {
        // The handle is still ours, the permission is not. One click fixes it,
        // and it has to be a click — the browser will not grant without one.
        folder = saved;
        needsReconnect = true;
        say(`${saved.name} needs one click to reconnect`);
      }
    }
    // A draft outranks whatever was just loaded: it is the newer state, and it
    // is the one nobody else has a copy of. But a served folder is one project,
    // and a draft from anywhere else — the demo car, another folder on this
    // origin — is not its work, so it stays out of the way.
    const served = folder?.kind === "served" ? folder : null;
    // The sprites made here and never saved come back to the list, kept per folder as the
    // draft is; the one that was open opens again, as the draft has it if it was drawn on.
    const held = recallDrafts(served?.id ?? null);
    drafts.list = held.list;
    draftsBack = true;
    const draft = recallDraft();
    const left = held.list.find((d) => d.id === held.open);
    if (draft && (!served || draft.folder === served.id)) {
      loadSprite(draft.sprite, draft.file);
      editor.dirty = true;
      if (left && draft.file === null) markOpen(left.id);
      const { file: from, base, sprite: drawn } = draft;
      // The file may be in another folder by now, and drawn on there: one of its size is taken for it.
      const moved =
        served && from && !entries.some((e) => e.file === from)
          ? (movedTo(from, (e) => !!base && e.version === base) ??
            movedTo(from, ({ sprite }) => sprite.w === drawn.w && sprite.h === drawn.h))
          : null;
      if (moved) filedAs(moved.file);
      const file = moved?.file ?? from;
      const now = file && served?.versions.get(file);
      const is = moved ? `${from} is ${file} now` : file;
      if (served && file && base !== now) {
        if (base) served.versions.set(file, base);
        blockedBy(now);
        const why = !now
          ? "was deleted on disk"
          : `${moved ? "and " : ""}has changed on disk since`;
        sayBad(`restored unsaved work — ${is} ${why}, and Save asks first`);
      } else say(moved ? `restored unsaved work — ${is}` : "restored unsaved work");
    } else if (left) {
      loadSprite(cloneSprite(left.sprite), null);
      editor.dirty = left.changed;
      markOpen(left.id);
      say(`${left.sprite.name} — not saved yet`);
    } else if (served) {
      // Nothing of this folder's was open: say what is in it.
      if (!editor.file) {
        say(
          `${served.name}: ${entries.length} sprite${entries.length === 1 ? "" : "s"} — open one from the folder`,
        );
      }
    } else if (firstVisit && !editor.file) {
      // Nothing restored and nothing ever seen: open on the example rather
      // than a blank 16×16 — the car is what the format exists to say.
      await openExample();
    }
    if (firstVisit && !served) helpOpen = true;
    // With no folder carrying the sheet, the example sprites sit under it as
    // the fallback. A RESTORED draft of the example car otherwise came back
    // with its `use: wheel` parts pointing at an empty sheet — the drawing
    // survived the reload and its wheels did not. A folder, opened now or
    // later, still replaces the sheet wholesale: your files outrank the demo.
    if (!folder) sheet.byName = { ...EXAMPLE_SHEET, ...sheet.byName };
  });

  // A served folder says when its files change — the model drawing through
  // MCP, another tab saving — so the editor is never a stale copy of them. The
  // server comes and goes under an open tab: what changed in between is found
  // by listing the folder again.
  $effect(() => {
    const f = folder;
    // Once what a reload left has come back: it says what the open file is based on.
    if (f?.kind !== "served" || !draftsBack) return;
    return watchFolder(f, {
      changed: (file, version) => void changedOnDisk(file, version),
      here: async () => {
        if (away) say(`${f.name}: the dev server is back`);
        await refresh().catch(() => {});
        away = false;
        failed = null;
      },
      away: () => {
        away = true;
        sayBad(`the dev server has stopped — your edits stay in this tab until it is back`);
      },
    });
  });

  /** A file changed under the editor. With nothing open or drawn, a new file opens: it is what the
   *  person is waiting to see. */
  async function changedOnDisk(file: string, version: string | null) {
    if (folder?.kind !== "served") return;
    const fresh = version !== null && !folder.versions.has(file);
    const blank = !editor.file && !holdingWork();
    await refresh().catch(() => {});
    const made = fresh && blank ? entries.find((e) => e.file === file) : null;
    if (made) await open(made);
  }

  async function reconnect() {
    if (!folder) return;
    if (!(await ensureWritable(folder))) return sayBad("permission refused");
    needsReconnect = false;
    await refresh();
    say(`${folder.name}: ${entries.length} sprites`);
  }

  // Keep a copy of unsaved work, so a reload — hot or otherwise — cannot eat a
  // drawing. Written on a timer rather than per stroke: a 72×18 sprite is a few
  // kB, but a pencil drag is hundreds of edits.
  $effect(() => {
    void editor.sprite;
    const file = editor.file;
    if (!editor.dirty) return;
    const served = folder?.kind === "served" ? folder.id : null;
    const id = setTimeout(() => {
      const base = file && folder?.kind === "served" ? folder.versions.get(file) : undefined;
      rememberDraft(asFiled(), file, served, base);
    }, 400);
    return () => clearTimeout(id);
  });

  // The marks laid on a file, which halves of it are mirrored and the side it was looked at from,
  // kept beside it: opened again, or after a reload, they are there.
  const folderKey = $derived(folder?.kind === "served" ? folder.id : (folder?.name ?? ""));
  const besideKey = $derived(editor.file ? `${folderKey}/${editor.file}` : null);
  function keepBeside<T>(
    /** `null` for nothing to keep. */
    now: () => T | null,
    kept: { recall: (key: string) => T | null; remember: (key: string, kept: T | null) => void },
    put: (kept: T) => void,
  ) {
    let last = { opened: -1, key: null as string | null };
    $effect(() => {
      const { opened } = editor;
      const held = now();
      const key = besideKey;
      const other = opened !== last.opened || (key !== last.key && !held);
      last = { opened, key };
      if (!key) return;
      const back = other && !held ? kept.recall(key) : null;
      if (back) untrack(() => put(back));
      else if (held || !other) kept.remember(key, held);
    });
  }
  keepBeside(() => (marks.list.length ? $state.snapshot(marks.list) : null), keptMarks, resetMarks);
  keepBeside(
    () => (Object.keys(editor.mirrors).length ? $state.snapshot(editor.mirrors) : null),
    keptMirrors,
    (mirrors) => (editor.mirrors = mirrors),
  );
  keepBeside(
    () => (editor.side === editor.cut.side ? null : editor.side),
    keptSides,
    (side) => {
      if (!unturnable()) turnTo(side);
    },
  );

  // And the sprites made here and never saved, on the same timer — once the ones a reload
  // left have come back, or an empty list would write over them.
  let draftsBack = $state(false);
  $effect(() => {
    if (!draftsBack) return;
    const list = draftsNow();
    const open = openId();
    const served = folder?.kind === "served" ? folder.id : null;
    const id = setTimeout(() => rememberDrafts(list, open, served), 400);
    return () => clearTimeout(id);
  });

  // A tab close with unsaved work is the one loss this tool can actually cause.
  $effect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (editor.dirty) e.preventDefault();
    };
    const hide = () => {
      if (document.hidden) void autosave();
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", hide);
    };
  });
</script>

<svelte:window oncontextmenu={contextmenu} onkeydown={keydown} onkeyup={keyup} onblur={blur} />

<div
  class={["app", { dropping }]}
  style:grid-template-columns={`${showing("left") ? "16rem" : "0"} 1fr ${
    showing("right") ? "16rem" : "0"
  } auto`}
  role="application"
  aria-label="Sprite editor"
  ondragover={(e) => {
    // FILES only. The timeline drags frames and steps about with the same
    // events, and without this the whole app lit up as a drop target every time
    // a thumbnail moved two places to the left.
    if (!e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    dropping = true;
  }}
  ondragleave={() => (dropping = false)}
  ondrop={(e) => {
    if (!e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    void drop(e);
  }}
>
  <header class="bar">
    <strong>sprite editor</strong>

    <!-- A MODE, so it sits where modes are reachable rather than folded into a
         rail. Solid is the default: a part on a body is a solid thing on a
         body, and see-through says something about the art that is not true. -->
    <label class="bg">
      Parts
      <SegmentedControl
        label="How the other parts are drawn"
        options={UNDERLAYS}
        value={panels.underlay}
        onchange={(id) => setUnderlay(id as Underlay)}
      />
    </label>

    <label class="bg">
      Backdrop
      <SegmentedControl
        label="What the sprite is seen against"
        options={BACKDROPS}
        value={backdrop.choice}
        onchange={(id) => setBackdrop(id as Theme)}
      />
    </label>

    <button class="size" onclick={openResize} title="Canvas size — crops or pads">
      {activeNode().w}×{activeNode().h}
      {#if bodyPath().length}<span class="who">{nodeName(editor.path)}</span>{/if}
    </button>

    <div class="acts">
      <button onclick={undoEdit} disabled={history.undo === 0} title="Undo (⌘Z)">Undo</button>
      <button onclick={redoEdit} disabled={history.redo === 0} title="Redo (⇧⌘Z)">Redo</button>
      <button onclick={() => startNew()} title="New sprite">New…</button>
      {#if needsReconnect}
        <button class="save" onclick={reconnect} title="Grant access to the remembered folder">
          Reconnect {folder?.name}
        </button>
      {:else if folder?.kind === "served"}
        <button
          disabled
          title={away
            ? "The dev server is not running. Unsaved work stays in this browser; start it to save"
            : "The folder this dev server serves"}
        >
          Folder: {folder.name}{away ? ", offline" : ""}
        </button>
      {:else}
        <button onclick={openFolder} title="Edit a folder of sprites in place">
          {folder ? `Folder: ${folder.name}` : "Open folder…"}
        </button>
      {/if}
      <!-- Greyed while there is nothing to throw away, or nowhere to throw it back
           to. Undo is the answer within a session; this is the answer after a
           reload, when the draft came back and the undo stack did not. -->
      <button
        onclick={revert}
        disabled={!savedName}
        title={savedName
          ? `Back to ${savedName}`
          : editor.dirty && !saveState
            ? "Never saved: nothing to go back to"
            : "No change since it was opened"}
      >
        Revert
      </button>
      <button onclick={() => (exporting = true)} title="A PNG of this frame, or a GIF of the run">
        Export…
      </button>
      {#if saveState}
        <button
          class={["save", { quiet: saveState !== "Unsaved" }]}
          onclick={() => void save()}
          title={saveHint}
        >
          {saveState}
        </button>
      {:else}
        <button class="save" onclick={() => void save()} title="Save (⌘S)">
          Save{editor.dirty ? " •" : ""}
        </button>
      {/if}
      <!-- The app's own two, rightmost — where every app in this family keeps
           them: what it is, and how you like it. -->
      <IconButton
        ghost
        active={helpOpen}
        label="How dab works"
        hint="How dab works (?)"
        onclick={() => (helpOpen = true)}
      >
        <CircleHelp size={15} />
      </IconButton>
      <IconButton
        ghost
        active={settingsOpen}
        label="Settings"
        onclick={() => (settingsOpen = true)}
      >
        <SettingsIcon size={15} />
      </IconButton>
    </div>
  </header>

  <!-- Navigate: what exists — the parts of this sprite, the sprites in the
       folder — as tabs, on the left. -->
  {#if showing("left")}
    <Navigator
      {entries}
      {problems}
      {folder}
      canWrite={folder?.kind === "served" || canWriteToDisk()}
      onopen={open}
      onrename={renameEntry}
      onmove={moveEntry}
      onduplicate={duplicateEntry}
      ondelete={deleteEntry}
      onforget={folder?.kind === "served" ? undefined : forgetFolder}
      ondetach={detach}
      onnew={startNew}
      onopendraft={(id) => void openDraftById(id)}
      ondiscarddraft={(id) => void discardDraft(id)}
      {onopensprite}
    />
  {/if}

  <main>
    <DepthBar />
    <Canvas onflatten={flatten} />
  </main>

  <!-- Across, under the canvas: a timeline is horizontal and a rail is not. The
       animations are lanes inside it, under the frames they name. -->
  {#if showing("dock")}
    {const open = $derived(!panels.folded.frames)}
    <div class="dock" style:height={open ? `min(${panels.dock}px, 70dvh)` : null}>
      {#if open}<DockEdge />{/if}
      <Frames {onopensprite} ondetach={detach} />
    </div>
  {/if}

  <!-- Subject: what you are working on — the sprite or part in hand and its
       colours. The tool rail sits against it, because a tool and the thing it
       draws in belong within a glance. -->
  {#if showing("right")}
    <aside class="right">
      <Inspector />
      <Palette />
      <Voxels />
    </aside>
  {/if}

  <ToolRail />

  <footer class="status">
    <!-- A paste is a state, not an event, so it says so for as long as it lasts.
         GIMP puts the same thing in the layer list with an Anchor button; there
         is no list here, and the status bar is the one place that is always on
         screen and never over the art. Ahead of the message, and nowhere near
         the region toggles: this is about the document, they are about the
         furniture. -->
    {#if pasteFloating()}
      <span class="afloat" data-testid="afloat">
        Floating
        <button title="Leave the paste here" onclick={dropPaste}>Drop</button>
      </span>
    {/if}
    {#if decalsNow()}
      <span class="afloat">
        Drawing only in {decalsNow()}
        <button title="Draw in every variant again (D)" onclick={() => drawDecals(false)}>
          Stop
        </button>
      </span>
    {/if}
    <span class={["msg", { bad: editor.statusBad }]}>{editor.status}</span>
    <!-- Where every editor puts them. A region toggle is the one thing folding
         a panel cannot do: fold all of them and the rail is still there, 16rem
         of empty background beside the drawing. -->
    <div class="chrome">
      <IconButton
        size="sm"
        ghost
        active={showing("left")}
        label="Sprites and parts"
        hint="Sprites and parts (⌘B)"
        onclick={() => toggleRegion("left")}
      >
        <PanelLeft size={13} />
      </IconButton>
      <IconButton
        size="sm"
        ghost
        active={showing("dock")}
        label="Frames and animations"
        hint="Frames and animations (⌘J)"
        onclick={() => toggleRegion("dock")}
      >
        <PanelBottom size={13} />
      </IconButton>
      <IconButton
        size="sm"
        ghost
        active={showing("right")}
        label="Sprite, palette and preview"
        hint="Sprite, palette and preview (⌘⌥B)"
        onclick={() => toggleRegion("right")}
      >
        <PanelRight size={13} />
      </IconButton>
    </div>
  </footer>
</div>

<!-- Mounted once, outside the layout: these have to be able to sit over any
     panel whatever that panel does with overflow — and to outlive the panel a
     question was asked from. Add-a-part is asked from the parts tree AND from
     the canvas menu, and the tree is one tab of a region that can be showing
     the folder instead. -->
<ContextMenu />
<AskDialog />
<AddPartDialog open={partDialog.open} onclose={closePartDialog} />
<LevelDialog open={levelDialog.open} onclose={closeLevelDialog} />
<ResizeDialog />
<MirrorDialog />
<NewSpriteDialog
  open={making}
  folders={folder ? folders : null}
  top={folder?.name ?? ""}
  into={makingIn}
  onclose={() => (making = false)}
  oncreate={makeSprite}
/>
<SettingsDialog open={settingsOpen} onclose={() => (settingsOpen = false)} />
<ExportDialog open={exporting} onclose={() => (exporting = false)} />
<HelpDialog open={helpOpen} onclose={closeHelp} onexample={openExample} />

<style>
  /* A drag here draws, turns or moves something, and is not to take the labels it passes over with it.
     What is there to be copied says so itself: an input, an error, the help. */
  :global(body) {
    margin: 0;
    -webkit-user-select: none;
    user-select: none;
  }
  :global(:is(input, textarea)) {
    -webkit-user-select: text;
    user-select: text;
  }
  .app {
    height: 100dvh;
    display: grid;
    /* The family's region map: Navigate left (what exists), Surface centre,
       Subject right (what you are working on), the tool rail beside the Subject
       panel it feeds, and the frame strip and animations ACROSS under the canvas, the
       way every timeline runs. */
    grid-template-rows: auto 1fr auto auto;
    grid-template-areas:
      "bar bar bar bar"
      "left main right rail"
      "left dock right rail"
      "status status status status";
    background: var(--halo-body);
    color: var(--halo-text-main);
    font-family: var(--halo-font-body);
  }
  .app.dropping {
    outline: 2px solid var(--halo-accent);
    outline-offset: -6px;
  }
  .bar {
    grid-area: bar;
    display: flex;
    align-items: center;
    gap: 1rem;
    padding: 0.5rem 0.75rem;
    border-bottom: 1px solid var(--halo-border);
    background: var(--halo-bg-light);
  }
  /* One height for all that is pressed or picked in it, whichever component it is from. */
  .bar > :global(:is(button, .seg)),
  .bar > label > :global(:is(select, .seg)),
  .acts > :global(button) {
    box-sizing: border-box;
    height: 1.75rem;
  }
  .bar :global(button[data-size]) {
    min-width: 1.75rem;
  }
  .bar strong {
    letter-spacing: 0.04em;
  }
  .acts {
    display: flex;
    gap: 0.25rem;
  }
  .size {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    font-variant-numeric: tabular-nums;
  }
  .size .who {
    color: var(--halo-text-light);
  }
  .bg {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.78rem;
    color: var(--halo-text-muted);
  }
  .acts {
    margin-left: auto;
  }
  aside {
    padding: 0.5rem 0.6rem;
    display: grid;
    gap: 0.6rem;
    align-content: start;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--halo-border) transparent;
    /* Without this the panel's content sets its minimum height, the middle grid
       row grows past the viewport, and the bottom of the rail — the frame strip —
       goes off the screen with no scrollbar to bring it back. A grid item has to
       be allowed to be shorter than its contents before `auto` can scroll. */
    min-height: 0;
    background: var(--halo-bg-light);
  }
  /* Placed, not auto-placed. The tool rail had never been given its area and
     had been landing in the right cell by luck: hiding the left rail freed the
     cell it was falling into and the tools went with it. */
  .app :global(nav.rail) {
    grid-area: rail;
  }
  /* The Navigate region brings its own tab strip and its own scroller, so it is
     placed rather than styled as one of the asides here. */
  .app :global(aside.nav) {
    grid-area: left;
    border-right: 1px solid var(--halo-border);
  }
  .right {
    grid-area: right;
    border-left: 1px solid var(--halo-border);
  }
  main {
    grid-area: main;
    display: flex;
    flex-direction: column;
    /* The canvas pane owns its own panning, so nothing here scrolls. */
    overflow: hidden;
    min-width: 0;
    min-height: 0;
  }
  main > :global(.pane) {
    flex: 1;
    min-height: 0;
  }
  .dock {
    grid-area: dock;
    position: relative;
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    box-sizing: border-box;
    padding: 0.6rem 0.75rem;
    border-top: 1px solid var(--halo-border);
    background: var(--halo-bg-light);
    min-width: 0;
  }
  /* As high as the dock whatever is in it: the timeline scrolls, and its heading stays. */
  .dock > :global(section) {
    grid-template-rows: auto minmax(0, 1fr);
    align-content: stretch;
    min-height: 0;
  }
  .dock > :global(section > .body) {
    grid-template-rows: minmax(0, 1fr);
    min-height: 0;
  }
  .status {
    grid-area: status;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.2rem 0.4rem 0.2rem 0.75rem;
    border-top: 1px solid var(--halo-border);
    background: var(--halo-bg-light);
    color: var(--halo-text-muted);
    font-size: 0.78rem;
    min-height: 1.6rem;
  }
  .msg {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* Refusals and failures in the error colour — "not saved" must not read with
     the same weight as "opened car.json". */
  .msg.bad {
    -webkit-user-select: text;
    user-select: text;
    color: var(--halo-error);
  }
  .chrome {
    display: flex;
    gap: 0.1rem;
  }
  /* Accent, matching the ants round the block it is about — the two are one
     statement said in two places, and the colour is the thread between them. */
  .afloat {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    flex: none;
    padding: 0.05rem 0.1rem 0.05rem 0.4rem;
    border: 1px solid var(--halo-accent);
    border-radius: 999px;
    background: var(--halo-accent-soft);
    color: var(--halo-accent);
    font-size: 0.72rem;
    white-space: nowrap;
  }
  .afloat button {
    background: none;
    border: 0;
    border-radius: 999px;
    padding: 0.1rem 0.45rem;
    color: var(--halo-accent);
    font: inherit;
    font-size: 0.72rem;
    cursor: pointer;
  }
  .afloat button:hover {
    background: var(--halo-accent);
    color: var(--halo-bg-main);
  }
  button {
    background: var(--halo-bg-main);
    color: var(--halo-text-main);
    border: 1px solid var(--halo-border);
    border-radius: var(--halo-radius-pill);
    padding: 0.3rem 0.55rem;
    font: inherit;
    font-size: 0.82rem;
    cursor: pointer;
  }
  button:hover:not(:disabled) {
    border-color: var(--halo-accent);
  }
  button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .save {
    border-color: var(--halo-accent);
  }
  /* A label more than a button while it saves itself, and as wide whatever it says. */
  .save.quiet {
    border-color: transparent;
    background: none;
    color: var(--halo-text-muted);
  }
  .acts > .save {
    min-width: 4.75rem;
  }
</style>
