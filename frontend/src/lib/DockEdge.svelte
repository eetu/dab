<script lang="ts">
  // The upper edge of the frames, dragged to make them as high as you like. They keep that height: what
  // is in them changes with every part picked, and the canvas above is not to move for it.
  import { panels, setDock } from "./panels.svelte";

  /** px an arrow key moves it. */
  const STEP = 16;
  /** The share of the window the frames may have: the rest is the canvas's. */
  const MOST = 0.7;

  const put = (high: number) => setDock(Math.min(high, innerHeight * MOST));

  let from = $state.raw<{ y: number; high: number } | null>(null);
  function down(e: PointerEvent) {
    if (e.button) return;
    const edge = e.currentTarget as HTMLElement;
    from = { y: e.clientY, high: edge.parentElement?.offsetHeight ?? panels.dock };
    try {
      edge.setPointerCapture(e.pointerId);
    } catch {
      /* a synthetic pointer: the drag still tracks, it just isn't captured */
    }
  }
  const move = (e: PointerEvent) => from && put(from.high + from.y - e.clientY);
  function up(e: PointerEvent) {
    from = null;
    // The arrows are for what is on the canvas again.
    (e.currentTarget as HTMLElement).blur();
  }
  function keyed(e: KeyboardEvent) {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    e.stopPropagation();
    put(panels.dock + (e.key === "ArrowUp" ? STEP : -STEP));
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class="edge"
  class:on={from}
  role="separator"
  aria-orientation="horizontal"
  aria-label="Height of the frames"
  aria-valuenow={panels.dock}
  tabindex="0"
  title="Drag to set the height, double-click to reset it"
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
  ondblclick={() => setDock()}
  onkeydown={keyed}
></div>

<style>
  /* Over the border, and wide enough to take hold of. */
  .edge {
    position: absolute;
    inset: -4px 0 auto;
    z-index: 5;
    height: 8px;
    cursor: ns-resize;
    touch-action: none;
  }
  .edge::after {
    content: "";
    position: absolute;
    inset: 3px 0;
    background: transparent;
  }
  .edge:hover::after,
  .edge:focus-visible::after,
  .edge.on::after {
    background: var(--halo-accent);
  }
  .edge:focus-visible {
    outline: none;
  }
</style>
