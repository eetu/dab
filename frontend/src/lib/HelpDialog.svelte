<script lang="ts">
  // How to use the thing, in the thing — for the standalone build especially,
  // where there is no README within reach and no repo to go read.
  import { TOOLS } from "./editor.svelte";
  import Modal from "./Modal.svelte";

  type Props = { open: boolean; onclose: () => void; onexample?: () => void };
  let { open, onclose, onexample }: Props = $props();

  const KEYS: [string, string][] = [
    ["⌘S", "Save"],
    ["⌘Z / ⇧⌘Z", "Undo · redo"],
    ["⌘A / ⌘C / ⌘X / ⌘V", "Select all · copy · cut · paste. With no selection, the whole frame"],
    ["Esc", "Cancel the drag, the paste or the selection, or leave playback or 3D"],
    ["Arrows (⇧ ×10)", "Move the selection, or the part"],
    ["⌫", "Delete the selection, or the part with Move (V)"],
    [", / .", "Previous · next frame"],
    ["< / >", "Previous · next layer, or section from another side. In 3D they move the cut"],
    ["⌥↑ / ⌥↓ (⇧ ×10)", "Move the part deeper · nearer"],
    ["P / N", "Play · onion skin"],
    ["T / ⇧T", "Turn to the next side · to the opposite side"],
    ["⇧N", "Onion skin for layers: show the ones before and after"],
    ["M / ⇧M", "Select on this layer · Select through: on every layer"],
    ["⌘-click", "Draw with the second colour. On a swatch, choose it"],
    ["X", "Swap the two colours"],
    ["[ / ]", "Smaller · larger brush, for the pencil, eraser and line"],
    ["Hold a tool's key", "Use that tool, then go back to the last one"],
    ["S", "Mirror"],
    ["C (hold)", "Compare the variant with the palette"],
    ["D", "Draw only in the variant shown"],
    ["⇧K / ⌥K", "Hide the marks · clear them, or bring them back"],
    ["Space-drag / ⌘-wheel", "Pan · zoom (0 fits, + and − step)"],
    ["⌘B / ⌘⌥B / ⌘J", "Show or hide the left panel, the right panel, the frames"],
  ];
</script>

<Modal {open} title="How dab works" wide {onclose}>
  <div class="cols">
    <section>
      <h3>Files</h3>
      <p>
        A sprite is a JSON file of character rows and a palette. <code>.</code> is transparent, and
        <code>#rrggbbaa</code> is a see-through colour. Under a dev server your work saves as you draw,
        and Revert brings back the sprite as you opened it. In a folder you opened yourself, press ⌘S.
      </p>
      <p>
        The list on the left groups sprites by folder, and the filter finds folders too. Right-click
        a sprite to move it to another folder. Parts that borrow the sprite still find it there.
      </p>
      <h3>Menus</h3>
      <p>
        Right-click a row, a thumbnail, a colour or the canvas to see what you can do there. The ⋯
        buttons open the same menus.
      </p>
      <h3>Parts</h3>
      <p>
        A part is a smaller drawing placed on the sprite, such as a door or a lamp, and has frames
        of its own. A borrowed part shows another sprite from the folder, so one wheel can serve
        every car. Drag a part with Move (V) to place it, or double-click to select a shape inside
        the part.
      </p>
      <h3>Animations</h3>
      <p>
        An animation is a named run of frames, shown as a lane under the strip. Click a cell in the
        lane to add or remove that frame, and click the name to reorder the steps. Repeat a step to
        hold the frame longer.
      </p>
      <p>
        Each part has a row of its own under the frames. Right-click a cell in the row to choose
        which of the part's frames shows there.
      </p>
      <h3>Layers</h3>
      <p>
        Layers stack behind the sprite and give it depth, for games that draw voxels. Add the first
        one from the sprite's ⋯ menu. The list on the left has the layers as the file stores them,
        from the front to the back: drag them into another order, or right-click one to name,
        duplicate or remove it. &lt; and &gt; step through them. Press ⇧N to see the layer before in
        blue and the layer after in green.
      </p>
      <p>
        <em>Select through</em> (⇧M, or the button above the canvas) has Select and Move take every layer
        at once, and M goes back to one. Use it to move a piece that runs through the sprite, such as
        the rear pillars of a car.
      </p>
      <h3>Rows and columns</h3>
      <p>
        Right-click a cell and choose <em>Rows and columns…</em> to add, duplicate or remove the row or
        the column of that cell. The canvas shows what each item would do as you point at it. It goes
        through every frame and layer, and parts past it move along.
      </p>
      <h3>Sides and 3D</h3>
      <p>
        The axes in the corner of the canvas turn the sprite. Click an end to draw on that side, or
        drag the axes to see the sprite in 3D. Let go near a side and the sprite snaps to it. From
        another side you draw on a section, which goes across the layers. Turning changes only what
        you see: the layers stay as the file has them.
      </p>
      <p>
        Two items in the sprite's ⋯ menu change the file. <em>Set this view as…</em> is for a sprite
        drawn from the wrong side: call what you see the top, and the sprite turns to match.
        <em>Layer direction…</em> restacks the layers front to back, top to bottom or right to left, and
        the sprite looks the same.
      </p>
      <p>
        The 3D panel on the right shows the whole sprite while you draw on a side. Drag the picture
        to turn it, and double-click for the front.
      </p>
      <h3>Cross-section</h3>
      <p>
        Step with &lt; and &gt; in 3D and the sprite is cut open there. Every tool works on the cut,
        at any angle. Drag beside the cut to turn the sprite, and drag the outline to move the cut.
        <em>Cross-section</em> above the canvas sets the side the sprite is cut from, or turns the cut
        off, on the canvas and in the 3D panel.
      </p>
      <h3>Parts in depth</h3>
      <p>
        A part you add begins on the layer you are at. Select the part and press ⌥↑ or ⌥↓ to move it
        deeper or nearer, or turn the sprite and drag the part from another side. The cut and the
        layer you look at stay where they are.
      </p>
      <p>
        Away from its layer, a part is tinted blue or green and can be moved but not drawn on. In 3D
        the selected part shows through whatever covers it, and <em>Transparency</em> above the canvas
        sets how clearly.
      </p>
      <h3>Marks</h3>
      <p>
        Marks (K) are guides that show on every layer and from every side, to line up what you draw.
        They are not saved in the file.
      </p>
      <h3>Mirror</h3>
      <p>
        Press S to draw a mirrored copy on the other half. The row above the canvas sets which
        halves are mirrored and counts the cells that differ; click the count to select them, or
        <em>Copy a half…</em> to make the halves alike.
      </p>
      <h3>Two colours</h3>
      <p>
        Hold ⌘ (Ctrl on Windows and Linux) to draw with a second colour. ⌘-click a swatch to choose
        it; until you do, it is transparent, so ⌘ erases. X swaps the two. In Settings, right-click
        can be set to draw with the second colour instead.
      </p>
      <h3>Variants and colours</h3>
      <p>
        To change one colour into another everywhere, select the new colour, right-click the old one
        and choose <em>Replace with</em>. Fill everywhere (⇧G) does the same on one frame and layer.
      </p>
      <p>
        A variant recolours the sprite without redrawing it. While a variant is shown, the palette
        shows and edits the variant's colours. A strip at a swatch's right edge is the palette's own
        colour; hold C to compare the two. Untick <em>Own colour in</em> to go back to the palette's.
      </p>
      <p>
        Rust, lettering or a stripe that one variant has is drawn as <em>decals</em>: show the
        variant, tick <em>Draw only in</em> under the palette (D), and draw. The eraser brings back what
        is under a decal. Decals colour what is drawn, so the shape stays the same in every variant.
      </p>
      <p>
        For colours that rotate during playback, such as water or lights, Shift-click a run of
        swatches and choose
        <em>Cycle these</em>. A colour can also name a material, such as rubber or steel, for the
        game to use.
      </p>
      <h3>Sizes</h3>
      <p>
        A sprite can be drawn again at another size, for a subject seen near and far. Choose
        <em>Add a size…</em> in the sprite's ⋯ menu.
      </p>
      <h3>Perspective</h3>
      <p>
        Copy something, then right-click and choose <em>Perspective brush</em>. Each click stamps
        the copy on a plane that you tilt into a floor or a wall. Drag the round anchor to where the
        copy should be at full size.
      </p>
      <h3>Rotate</h3>
      <p>
        Right-click and choose <em>Rotate…</em> Spin turns the art flat. Swing and Tilt turn it on a
        hinge, like a door or a bonnet. Set <em>frames</em> to make an animation of the movement. Angles
        other than quarter turns add colours, and the bar shows how many before you apply.
      </p>
    </section>
    <section>
      <h3>Tools</h3>
      <ul>
        {#each TOOLS as t (t.id)}
          <li>
            <kbd>{t.key.toUpperCase()}</kbd> <strong>{t.label}</strong>: {t.hint}
            {#if t.other}
              <span class="more"><kbd>⇧{t.key.toUpperCase()}</kbd> {t.other.words[1]}</span>
            {/if}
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
    -webkit-user-select: text;
    user-select: text;
    display: grid;
    grid-template-columns: 1.4fr 1fr;
    gap: 1.6rem;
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
