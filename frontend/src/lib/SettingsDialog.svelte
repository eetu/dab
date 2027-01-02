<script lang="ts">
  // Settings: the few choices that are about the APP rather than the document.
  //
  // A dialog rather than a panel because these are set once and left — a theme
  // is not something you adjust mid-drawing, and a permanent panel would spend
  // rail height on it forever.
  import { editor } from "./editor.svelte";
  import Modal from "./Modal.svelte";
  import SegmentedControl from "./SegmentedControl.svelte";
  import { setTheme, theme, THEMES } from "./theme.svelte";

  type Props = { open: boolean; onclose: () => void };
  let { open, onclose }: Props = $props();

  const LINES = [
    { id: "every", label: "Every cell" },
    { id: "perfect", label: "Pixel-perfect" },
  ];
  const RIGHT = [
    { id: "menu", label: "Opens the menu" },
    { id: "draws", label: "Draws with the second colour" },
  ];
</script>

<Modal {open} title="Settings" {onclose}>
  <div class="row">
    <span class="what">Theme</span>
    <SegmentedControl
      label="Theme"
      options={THEMES}
      value={theme.choice}
      onchange={(id) => setTheme(id as (typeof THEMES)[number]["id"])}
    />
  </div>
  <p class="note">
    The canvas follows the theme while <em>Backdrop</em> in the header is on Auto.
  </p>
  <div class="row">
    <span class="what">Freehand lines</span>
    <SegmentedControl
      label="Freehand lines"
      options={LINES}
      value={editor.pixelPerfect ? "perfect" : "every"}
      onchange={(id) => (editor.pixelPerfect = id === "perfect")}
    />
  </div>
  <p class="note">
    Pixel-perfect leaves out the corner pixels where a line 1 px wide goes diagonally.
  </p>
  <div class="row">
    <span class="what">Right-click</span>
    <SegmentedControl
      label="Right-click"
      options={RIGHT}
      value={editor.rightDraws ? "draws" : "menu"}
      onchange={(id) => (editor.rightDraws = id === "draws")}
    />
  </div>
  <p class="note">
    It draws only with a tool that has a colour. ⌃-click still opens the menu, as does Ctrl and a
    right-click on Windows and Linux.
  </p>

  {#snippet footer()}
    <span class="gap"></span>
    <button class="go" onclick={onclose}>Done</button>
  {/snippet}
</Modal>

<style>
  .row {
    display: flex;
    align-items: center;
    gap: 0.8rem;
  }
  .what {
    font-size: 0.8rem;
    color: var(--halo-text-muted);
    min-width: 6rem;
  }
  .note {
    margin: 0 0 0.6rem;
    font-size: 0.72rem;
    line-height: 1.45;
    color: var(--halo-text-light);
  }
</style>
