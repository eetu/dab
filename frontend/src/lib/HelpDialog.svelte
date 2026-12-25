<script lang="ts">
  // How to use the thing, in the thing — for the standalone build especially,
  // where there is no README within reach and no repo to go read.
  import { TOOLS } from "./editor.svelte";
  import Modal from "./Modal.svelte";

  type Props = { open: boolean; onclose: () => void; onexample?: () => void };
  let { open, onclose, onexample }: Props = $props();

  const KEYS: [string, string][] = [
    ["⌘S", "Save now: in place, or as a download"],
    ["⌘Z / ⇧⌘Z", "Undo / redo"],
    ["⌘A / ⌘C / ⌘X / ⌘V", "Select all, copy, cut, paste; the whole frame if nothing is selected"],
    ["Esc", "Cancel the drag, the playing, the look in 3D or the paste, then deselect"],
    ["Arrows (⇧ ×10)", "Nudge the selection or the picked part; otherwise step frames"],
    ["⌫", "Delete the selection or the picked part"],
    [", / .", "Previous / next frame"],
    ["< / >", "Previous / next slice"],
    ["P / N", "Play or stop · onion skin"],
    ["T / ⇧T", "Turn a sprite in depth to its next side · to the opposite one"],
    ["⇧N", "Show or hide the slices either side"],
    ["⇧M", "Select through to the other side, or on this slice only"],
    ["X", "Mirror: what you draw on one half goes on the other half too"],
    ["⇧K / ⌥K", "Show or hide the marks · clear them, or put them back"],
    ["Space-drag / ⌘-wheel", "Pan · zoom at the cursor (0 fits, + and − step)"],
    ["⌥-click", "Take the colour under the cursor, with any tool"],
    ["⌘B / ⌘⌥B / ⌘J", "Show or hide the left panel, the right panel, the frames"],
  ];
</script>

<Modal {open} title="How dab works" {onclose}>
  <div class="cols">
    <section>
      <h3>The idea</h3>
      <p>
        A sprite is rows of characters and a palette, saved as JSON. <code>.</code> is transparent,
        and <code>#rrggbbaa</code> is a colour you can see through. Under your dev server a sprite saves
        itself as you draw, and Revert goes back to how it was when you opened it. In a folder you open
        yourself, ⌘S saves in place.
      </p>
      <h3>Right-click everything</h3>
      <p>
        Every row, thumbnail and swatch has a menu, and so has the canvas. A ⋯ button opens the same
        one, and a greyed item says why.
      </p>
      <h3>Parts</h3>
      <p>
        A part is a grid of its own placed on the sprite, such as a door or a lamp, with its own
        frames. A borrowed part draws another sprite in the folder, so one wheel can serve every
        car. With Move (V), click a part to pick it and drag it into place, or double-click it to
        pick a shape in it.
      </p>
      <h3>Frames and animations</h3>
      <p>
        An animation is a named run of frames, shown as a lane under the strip. Click a cell to put
        that frame in or take it out, or drag across several. Click the name to reorder the steps. A
        step repeated is a pause.
      </p>
      <h3>Depth</h3>
      <p>
        Slices give a sprite depth, for a game that reads it as voxels. Each is the same grid one
        voxel further on, and the sprite's ⋯ adds one. The axes in the corner of the canvas then
        turn the sprite: press an end to draw on that side, and the end facing you for the opposite
        side. Drag the axes to look at the whole sprite in 3D, with the slice in hand and the mirror
        outlined. Let go near a side and the sprite turns to it, ready to draw on. Esc goes back to
        the side you drew on.
      </p>
      <p>
        Turning is only a view. The file keeps its slices from one side, whichever side you draw on.
        To change that side, choose <em>Slice the file from the top</em> in the sprite's ⋯.
      </p>
      <p>
        The 3D panel shows the sprite cut across. Cut it from a side to look inside, and drag the
        dashed line to move the cut. The canvas turns to that side and shows the slice it is cut at,
        unless you shut the eye beside the slider.
      </p>
      <p>
        To move a piece that runs through the slices, such as a car's rear pillars with the window
        and the roof between them, press ⇧M, or the button under Move: <em>
          Select through to the other side
        </em>. The canvas then shows the other slices dimmed, and one box moves, copies or deletes
        the piece on all of them. To close the gap a move leaves, copy a strip from beside it, paste
        and drag it in.
      </p>
      <p>
        To line up what you draw across slices, lay a mark (K) on one: a spot, a line, or from the
        right-click menu the outline of a selection. It shows at the same place on every slice and
        from every side. Press on a mark to take it off, and drag to take off others.
      </p>
      <h3>Mirror</h3>
      <p>
        Press X to draw both halves at once, for a thing that is the same on both sides, such as a
        car or a face. The row above the canvas says which halves are mirrored and how many cells
        differ between them. What differs already, such as lettering on one side, stays until you
        draw over it. To copy one half over the other in one go, choose <em>Mirror…</em>
      </p>
      <h3>Colours</h3>
      <p>
        A variant recolours the sprite without redrawing it. To make colours rotate as it plays,
        like water or lights, Shift-click a run of swatches and choose <em>Cycle these</em>. A
        colour can be <em>made of</em> a material, which a game can burn, melt or float it by.
      </p>
      <h3>Levels</h3>
      <p>
        A level is the sprite drawn at another size, for a subject seen near and far. It has the
        sprite's frames and animations. <em>New level…</em> is in the sprite's ⋯.
      </p>
      <h3>Perspective</h3>
      <p>
        Copy something, then right-click → <em>Perspective brush</em>. Each click stamps the copy on
        a plane you tilt into a floor or a wall. Drag the round anchor to where the plane is at true
        size.
      </p>
      <h3>Turning</h3>
      <p>
        Right-click → <em>Rotate…</em> Spin turns the art flat, while Swing and Tilt turn it on a
        hinge you can drag, like a door or a bonnet. Set <em>frames</em> to write the whole movement as
        an animation. Quarter turns are exact; other angles add colours, and the bar counts them before
        you apply. Flatten a sprite with parts first.
      </p>
    </section>
    <section>
      <h3>Tools</h3>
      <ul>
        {#each TOOLS as t (t.id)}
          <li>
            <kbd>{t.key.toUpperCase()}</kbd> <strong>{t.label}</strong> — {t.hint}
            {#each t.more ?? [] as [press, does] (press)}
              <span class="more"><kbd>{press}</kbd> {does}</span>
            {/each}
          </li>
        {/each}
      </ul>
      <h3>Keys</h3>
      <ul>
        {#each KEYS as [k, what] (k)}
          <li><kbd>{k}</kbd> {what}</li>
        {/each}
      </ul>
    </section>
  </div>

  {#snippet footer()}
    <span class="hintline">Open this again with <kbd>?</kbd></span>
    <span class="gap"></span>
    {#if onexample}
      <button
        onclick={() => {
          onexample();
          onclose();
        }}
        title="A car made of parts"
      >
        Open the example car
      </button>
    {/if}
    <button class="go" onclick={onclose}>Draw</button>
  {/snippet}
</Modal>

<style>
  .cols {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1.2rem;
    max-width: 44rem;
    max-height: 60dvh;
    overflow-y: auto;
    scrollbar-width: thin;
  }
  @media (max-width: 720px) {
    .cols {
      grid-template-columns: 1fr;
    }
  }
  h3 {
    margin: 0.6rem 0 0.2rem;
    font-size: 0.72rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--halo-text-muted);
  }
  h3:first-child {
    margin-top: 0;
  }
  p {
    margin: 0 0 0.4rem;
    font-size: 0.76rem;
    line-height: 1.5;
    color: var(--halo-text-main);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.25rem;
  }
  li {
    font-size: 0.74rem;
    line-height: 1.4;
    color: var(--halo-text-main);
  }
  kbd {
    display: inline-block;
    min-width: 1.1rem;
    padding: 0 0.25rem;
    border: 1px solid var(--halo-border);
    border-bottom-width: 2px;
    border-radius: 4px;
    background: var(--halo-bg-light);
    font-family: ui-monospace, monospace;
    font-size: 0.68rem;
    text-align: center;
    color: var(--halo-text-main);
  }
  .more {
    display: block;
    margin: 0.15rem 0 0 1.4rem;
    color: var(--halo-text-muted);
  }
  code {
    font-family: ui-monospace, monospace;
    font-size: 0.7rem;
    color: var(--halo-text-muted);
  }
  .hintline {
    font-size: 0.7rem;
    color: var(--halo-text-light);
  }
</style>
