# Changelog

Notable changes to `@anarkisti/dab`. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and dab uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Parts in depth.** A sprite with slices has parts too: seats and an engine in a car, its doors. A
  part begins on the slice in hand when you add it, ⌥↑ and ⌥↓ take it deeper and nearer, and Move (V)
  places it on any side you turn to. With a part in hand, `<`, `>` and the cut in 3D still go from slice
  to slice, and the part stays where it is. In 3D the part in hand shows through whatever covers it: a seat
  through the car's door. _Transparency_ above the canvas says how clearly. A borrowed sprite fits whichever way its own slices are cut. In
  the file a part's `z` is the slice it begins on, and its `flip` can take `d`, front for back. Over
  MCP, `part` takes a slice as its node and `move_part` takes `z`, `dz` and `flip`. In core,
  `voxelsOf` has the parts in it, and `solidsOf` gives each on its own.
- **Sprites in folders.** The list groups them by folder, folded until you open one, and the filter
  finds folders too. Right-click a sprite to move it to a folder, or a folder to add a sprite there.
  A part that borrows a sprite by name finds it in any folder.
- **Mirror** (S, or the button in the tool rail): what you draw, move, paste or delete on one half
  goes on the other half too, down the middle, across it, or from front to back through the slices.
  The row above the canvas says which halves and how many cells differ between them, and pressing
  that number selects them. What differs already, such as lettering, stays. The MCP tools that draw
  take `mirror` for the same.
- **A sprite in depth turns on the canvas.** Press an end of the axes in the corner to draw on that
  side: the front, the top and the right as before, and now the back, the bottom and the left. Drag
  the axes to look at the whole sprite in 3D, with the slice in hand and the mirror outlined. Let go
  near a side and the sprite turns to it.
- **Cut a sprite open in 3D and draw on the cut**, at any angle and with every tool. Stepping to
  another slice cuts there, as does dragging the slice's outline. A drag beside the cut turns the
  sprite.
- ⇧T turns to the opposite side.
- **Draw on one variant alone.** With a variant shown, tick _Draw only in_ under the palette (D) and
  what you draw is that variant's own: rust, lettering, a stripe. The eraser brings back what is under
  it, and the other variants never change. The status bar says so for as long as it is on, and showing
  another variant ends it. The variant can have colours of its own for it, which stay
  out of the palette. In the file these are `decals`; the MCP tools that draw, `read_frame` and
  `palette` take `variant` for the same, and core draws them wherever it takes a variant.
- **Hold C to compare a variant with the palette.** The palette's own colours slide out over half of
  each swatch that differs, for as long as C, or the button above the swatches, is held.
- **Layers are dragged into another order** in the sprite's list, the front one among them, which can
  now be named and removed too. A layer's menu duplicates it or adds an empty one on either side.
- **Rows and columns…** in the canvas's right-click menu inserts an empty row above or below the cell, or
  a column left or right of it, duplicates one or removes one, on every layer and frame. Point at an item
  to see it on the canvas first: the line it is about, and in grey the new one where it would go.
- **Two colours in hand.** Hold ⌘ (Ctrl on Windows and Linux) to draw with the second one, and press X to
  swap the two. ⌘-click a swatch to choose it, or ⌥⌘-click a cell; until you do, it erases.
- **A tool's key held lends the tool:** hold G, fill, let go, and the pencil is back. A tap picks the
  tool as before.
- **Fill shows the cells it would fill** under the pointer, and the pencil, eraser, fill and picker each
  have a pointer of their own.
- **Brush sizes** for the pencil, the eraser and the line: `[` and `]`, or right-click the tool.
- **⇧-click with the pencil or the eraser** draws a straight line from the last point. ⇧ also keeps a line
  level, upright or at 45°.
- **Fill everywhere** (⇧G) fills every pixel of the colour you click, connected or not. _Replace with_ in a
  swatch's menu changes a colour into the selected one on every frame and layer.
- In Settings: pixel-perfect freehand lines, and a right-click that draws with the second colour.
- Over MCP, `draw` fills every cell of a character with `all`, and `palette` has `replace`. In core:
  `replaceColour`, `samePoints`, `brushPoints`, `withoutCorners`, `squareTo` and `straightTo`.
- Over MCP, `slice` has `move`, an empty slice with `blank`, and takes 0 for the sprite's own grid;
  `transform` adds and removes rows and columns. In core: `moveSlice`, `addLine`, `removeLine`, and
  `front`, the name of a sprite's own grid, in the file.
- **Rebase hand edits onto new generated art**, over MCP: when a script draws a sprite again, `rebase`
  puts on it what you drew by hand since, and says where both changed the same cell or colour. What you
  painted on a sprite in depth stays on its surface when the new one is thicker or thinner. `diff`, `carry`
  and `mirror` can start from any commit too, as `git:<commit>`. In core: `rebase`.
- **Outline and shade**, over MCP: `outline` draws a line round what is drawn or along its edge, and
  `shade` colours it from light to dark, following its form, with the light from any of eight
  directions. In core: `outlinePoints` and `shadeCells`.
- **Renders of a pose**, over MCP: `render` and `render_lineup` take `pose` to show parts moved, mirrored, on
  another frame or animation, or left out, without changing the file.
- **Lift a piece from a point**, over MCP: `part` `lift` takes `seeds`, and lifts only what touches them,
  followed through the frames. In core: `pieceIn`.
- Over MCP, `palette` adds or recolours several colours in one call with `colours`.
- **Choose which frame a part shows**: right-click its cell under the frames and pick from pictures of its
  frames. With an animation selected, only that frame of it changes, for that part alone. With none, the
  part is held at the frame you pick until you choose _Stop holding_.
- **A dashed box shows the selection in 3D**, on the canvas and in the 3D panel: one slice thick, or
  through all of them.

### Changed

- **One cross-section for the canvas and the 3D panel.** _Cross-section_ above the canvas is Off,
  Front, Top or Side, and both show it. The 3D panel's own buttons, slider and eye are gone: its
  outline is the slice you draw on, and dragging it moves the cut in both.
- **The canvas keeps its size and zoom** whatever you select. The frames below are as high as you drag
  their upper edge, and the row above the canvas is always one line.
- **⇧ makes a square or a circle** with Rect and Ellipse, as in other editors. Filled ones are ⇧R and ⇧O,
  and R and O are outlines again.
- `[` and `]` no longer zoom; `+` and `−` do.
- **The arrow keys move the selection, or else the part, with any tool.** Frames step with `,` and `.`
  alone.
- **The list of a sprite in depth shows the layers of its file**, the same ones in the same order
  whichever side you draw on. They fold under one row, _Layers_. What another side steps through is
  called a section, and a level is now called a size; the file and the MCP tools still say slices and
  levels.
- **A sprite's picture in the list is all of it**, so one whose front layer is empty is no longer blank.
- Dragging over the editor no longer selects its labels and pictures. Inputs, errors and the help can
  still be selected.
- **While a variant is shown, the palette shows and edits the variant's colours**, so the swatch
  you picked is the colour you paint. A strip at a swatch's right edge is the palette's own colour,
  and unticking _Own colour in_ under the swatches goes back to it. The second list of colours under
  Variants is gone.
- A new variant follows the palette until you change a colour in it, rather than starting as a copy.
  For a variant made before, _Drop colours that match the palette_ in its ⋯ does the same.
- **Turning a sprite no longer changes its file.** The file keeps its slices from one side, and
  their names, whichever side you draw on, so a diff shows only what was drawn. _Layer
  direction…_ in the sprite's ⋯ changes that side, as `recut` does over MCP. _Set this view as…_ is for a
  sprite drawn facing the wrong way: what you look at becomes its front, top or right.
- **The tool rail starts with Move and Select**, then drawing, shapes, guides and the view.
- **Select through is a switch in the row above the canvas**, for Select and Move alike, rather than a
  button in the tool rail. ⇧M turns it on and M goes back to one slice; Select's icon and the
  letter on it show which.
- Revert is always in the header, greyed while there is nothing to go back to, so Undo and Redo stay
  where they are.
- **More in the right-click menus:** a part's row under the frames has the same menu as in the list, a
  colour's menu opens the colour picker, and Paste is greyed when nothing has been copied.
- Shorter tooltips, and _How dab works_ rewritten.
- Over MCP, `read_sprite` no longer repeats the palette, variants and animations that a part or a level
  shares with the sprite or with an earlier part.
- _Mirror…_ on what is selected keeps either half, whichever of the two the selection is on.

### Fixed

- Circles and ellipses are as wide and high as their box, without a single pixel sticking out at each end.
- Safari's Adaptive Dark Mode no longer darkens the light colours in the palette.
- A colour that only another slice is drawn in no longer counts as unused in the palette.
- The menu on the sprite's own row changes the sprite, not the part that is in hand.
- Part names are no longer cut short by the name of the sprite they borrow.
- Play says that the animation has only one frame, not the sprite.
- The list of parts under the frames stays when you step from the front to the slices behind it.
- A pencil stroke that starts on a cell of its own colour can be undone.
- After a reload, unsaved work on a sprite that has moved to another folder opens as that sprite, not as a
  second one outside the folders.

## [0.2.8] - 2026-12-25

### Added

- **The cross-section moves by its dashed line** in the 3D panel, and you draw on the slice it is cut
  at, from whichever side it is cut. The eye beside the slider turns that off.
- **Marks:** the Mark tool (K) lays a crosshair with a click and a line with a drag, and the
  right-click menu marks a selection's outline. A mark shows at the same place on every slice and
  from every side, and never goes into the file. Press on a mark to take it off, and drag to take
  off others. ⇧K hides the marks, and ⌥K clears them.
- **Select through to the other side** (⇧M, or the button under Move): one box moves, copies, pastes,
  flips or deletes on every slice at once. The other slices show dimmed behind the one you draw.
- **< and >** step to the previous and the next slice, as do the arrows above the canvas.
- A line under the canvas says what other keys do with the tool in hand.

### Changed

- Front, Top and Side, the slices either side and the marks are in a row above the canvas, in words.
- **The backdrop is Auto, Dark or Light:** Auto goes by the editor's theme, and Dark and Light stay
  as picked. All three are a checker now, and the 3D panel and the thumbnails have it too.
- **Variants are chips** with their colours on them: press one to show it, double-click its name to
  rename it, and right-click or ⋯ for the rest, Remove among it.

### Fixed

- Canvas size on a slice resizes the whole sprite, not that slice alone.
- A block put down half over the left or top edge moves from where it is when it is moved again.
- Caps Lock no longer turns N into ⇧N.
- A variant's colours say "inherited" beside the colour instead of over it.
- A variant or cycle renamed to a name already taken says so.

## [0.2.7] - 2026-12-23

### Added

- **Front, Top, Side:** a sprite with slices can be drawn on from any of the three. The header's
  switch (or T) cuts the same voxels along another axis; the `slice` tool's `recut` does it for a
  model, and `recutSlices` in `@anarkisti/dab/core` for a script.
- **Zoom and pan in the 3D panel:** pinch or ⌘-wheel zooms at the pointer, a scroll or Space-drag
  pans, and it turns about what is in the middle, so a detail stays in sight.
- **The slices either side** of the one you draw show faintly behind it, the one before blue and the
  one after green. ⇧N or the button beside Front, Top, Side turns them off.
- **A cross-section in the 3D panel:** cut across from the front, the top or the side and move the
  cut along, to look inside for holes and walls that stop short. A dashed line shows the plane, and
  it opens at the slice in hand.
- **Mirror…** in the sprite's and the selection's menus draws one half over the other as its mirror
  image: left, right, top, bottom, front or back, through every slice, or only what is selected.
- **`mirror`**, an MCP tool: the same for a model, and with `since` only what has been drawn on one
  side since a version goes over. `mirrorSide` in `@anarkisti/dab/core` for a script.
- `diff`, `carry` and `mirror` take `committed` for a version: the file as git has it.
- **It saves itself:** under your dev server the open sprite is written half a second after you
  pause, so a model always sees what you have drawn. The Save button is now a label: Saving…, Saved,
  or Unsaved when it needs you, because the file changed on disk or the name is taken.
- The header says when the dev server has stopped. Your edits stay in the tab, and are saved when it
  is back unless the file has changed meanwhile.
- `"stack": "left"`: the sprite's grid is its side, seen from the right, and its slices go left.

### Changed

- **Move (V) is the arrow:** a click takes what is under the pointer, a part or a shape, and the
  same press drags it, so it works on a sprite without parts and on a slice too. A double-click goes
  deeper: the shape in a part, then its colour. A box dragged from nothing picks what it touches.
- **Select (M) only draws boxes:** a click deselects. A box can start and end off the grid, and
  Shift adds to the selection.
- Move and Select share the selection: box with M, carry with V.
- **Revert** goes back to the file as you opened it, or takes the newer one on disk when that is in
  the way. It no longer asks, since undo takes it back.
- Shorter text throughout the editor: help, hints, notes and messages.
- The 3D panel first looks from the right, with the three sides you can draw from in sight.

### Fixed

- A part dragged past the sprite's edge stays under the pointer, and Escape cancels the drag.
- The editor no longer has a margin round it that made the page scroll.
- The Vite plugin works on a dev server with `server.https`: it refused every file there.
- MCP is back on its port after Vite restarts, and a test run that loads the config leaves it alone.
- The header's controls are all one height.
- `diff` said "no change" of what was drawn on a slice. It goes into them now, compares place for
  place when the slices are cut another way, and says what became what.
- A draft restored after a reload was saved over a file that had changed since it was drawn, without
  asking.
- Two files changed on disk at once could leave the open one as it was in the editor.
- Renaming a sprite to another's name wrote over that one without asking.
- A tab left open does not save into another project's folder that its port has come to serve.
- Flipping a sprite, in the editor or by `transform`, turned its front over and left its slices.

## [0.2.6] - 2026-12-22

### Added

- **`open_editor`**, an MCP tool: a model opens the editor on the folder it draws in, in your
  browser, and you watch its changes arrive.
- `dab edit --root DIR` opens the same editor without a model.
- `--port` or `DAB_PORT` sets the editor's port. Without them it is the first free one from 3062.

### Changed

- With nothing open and nothing drawn, the editor opens a new file in the folder by itself.

## [0.2.5] - 2026-10-13

### Fixed

- Playing a part's animation also moved every other part; now only that part plays.

## [0.2.4] - 2026-10-11

### Changed

- "Add part…" is in the sprite row's ⋯ menu only.

## [0.2.3] - 2026-10-11

### Added

- **Materials:** `"materials": { "A": "rubber" }` names what a palette colour is made of. Set it in
  the editor's "made of" field or with the `palette` tool's `material` op; `voxelsOf` returns it.
- The sprites panel's + makes a new sprite. It stays listed as a draft until saved or discarded, and
  survives a reload.

## [0.2.2] - 2026-10-11

### Added

- `"stack": "down"` turns a sprite's slices into floors below its grid, for things drawn from above.

## [0.2.1] - 2026-10-11

### Added

- **Slices:** `slices` gives a sprite depth, a voxel per slice. The editor shows it in a 3D panel, and
  the `slice` tool edits it.
- `voxelsOf` in `@anarkisti/dab/core` reads a sprite with slices as voxels.

## [0.2.0] - 2026-10-06

### Added

- `@anarkisti/dab/core`, for a game to draw its sprites with: `layers`, `pixels`, `assembly`,
  `frameAt` and the validator.
- `order_part`, an MCP tool, moves a part forward or back in the drawing order.

### Changed

- The package has no dependencies: installing it adds 1.3 MiB instead of 17.5 MiB.

### Fixed

- `read_sprite` lists parts in the order they are drawn.

## [0.1.0] - 2026-10-04

### Added

- `dab mcp`, an MCP server for drawing in a folder of sprites.
- `@anarkisti/dab/vite`, a Vite plugin that serves the editor in a project's dev server.

[Unreleased]: https://github.com/eetu/dab/compare/v0.2.8...HEAD
[0.2.8]: https://github.com/eetu/dab/compare/v0.2.7...v0.2.8
[0.2.7]: https://github.com/eetu/dab/compare/v0.2.6...v0.2.7
[0.2.6]: https://github.com/eetu/dab/compare/v0.2.5...v0.2.6
[0.2.5]: https://github.com/eetu/dab/compare/v0.2.4...v0.2.5
[0.2.4]: https://github.com/eetu/dab/compare/v0.2.3...v0.2.4
[0.2.3]: https://github.com/eetu/dab/compare/v0.2.2...v0.2.3
[0.2.2]: https://github.com/eetu/dab/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/eetu/dab/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/eetu/dab/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/eetu/dab/releases/tag/v0.1.0
