# Changelog

Notable changes to `@anarkisti/dab`. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and dab uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Security

- The bundled `hono`, `@hono/node-server` and `fast-uri` are updated to versions without known
  vulnerabilities.

## [0.3.0] - 2027-01-02

### Added

- **Parts in depth:** a sprite with layers can have parts standing in it, such as the seats of a car.
  ⌥↑ and ⌥↓ move a part deeper and nearer, and in 3D the part shows through what covers it.
- **Turn the sprite on the canvas:** click an end of the axes in the corner to draw on any of the six
  sides, or drag the axes to see the sprite in 3D. ⇧T turns to the opposite side.
- **Draw on a cut in 3D:** `<` and `>` cut the sprite open at a layer, and every tool draws on the cut.
  A dashed box shows how deep the selection goes.
- **Mirror** (S): what you draw, move, paste or delete on one half goes on the other half too. The
  row above the canvas counts the cells that differ.
- **Decals:** tick _Draw only in_ under the palette (D) to draw rust, lettering or a stripe on one
  variant without changing the others.
- **Two colours in hand:** hold ⌘ (Ctrl on Windows and Linux) to draw with the second, and press X to
  swap them. In Settings, a right-click can draw with the second colour too.
- **Drawing tools:** brush sizes, straight lines with ⇧-click, _Fill everywhere_ (⇧G), a preview of
  the cells a fill takes, and pixel-perfect lines in Settings.
- **Hold a tool's key** to borrow the tool: hold G, fill, let go, and the pencil is back.
- **Folders:** the list groups sprites by folder, and a right-click moves a sprite to another one.
  Parts that borrow the sprite still find it there.
- **Rows and columns…** in the canvas's right-click menu adds, duplicates or removes a line through
  every layer and frame.
- **Layers in the list** can be dragged into another order, named, duplicated and removed, the front
  one too.
- **Choose which frame a part shows:** right-click the part's cell under the frames.
- **Colours:** hold C to compare a variant with the palette, and _Replace with_ in a swatch's menu
  changes one colour into another on every frame and layer.
- **New MCP tools:** `rebase` puts your hand edits onto a newly generated version of a sprite,
  `outline` draws a line round the art, and `shade` colours the art from light to dark by its form.
- **More in the MCP tools:** `mirror` and `variant` when drawing, `pose` when rendering, rows and
  columns in `transform`, and `git:<commit>` wherever a tool takes an earlier version.
- **In `@anarkisti/dab/core`:** the new operations, among them `rebase`, `outlinePoints`, `shadeCells`,
  `mirrorCells` and `addLine`, and `solidsOf`, which gives each part of a model as voxels of its own.

### Changed

- Files with parts in depth or decals need this version to be read: 0.2.8 refuses them, or draws them
  without what is new. [The format](https://github.com/eetu/dab/blob/main/FORMAT.md) describes both.
- **Turning a sprite no longer changes its file.** Use _Layer direction…_ in the sprite's ⋯ menu, or
  `recut` over MCP, to cut the file's layers another way.
- **Keys:** the arrows always move the selection or the part, and only `,` and `.` step frames. `[` and
  `]` set the brush size, and `+` and `−` zoom.
- **⇧ with Rect and Ellipse** makes a square or a circle, rather than a filled shape. For filled ones,
  press ⇧R and ⇧O.
- **While a variant is shown, the palette is the variant's:** its swatches show and change the
  variant's colours, and a strip at a swatch's edge is the palette's own colour.
- A new variant follows the palette until you change a colour in it. For an older one, choose _Drop
  colours that match the palette_ in its ⋯ menu.
- **One cross-section** for the canvas and the 3D panel, set in the row above the canvas. The 3D
  panel's own buttons, slider and eye are gone.
- **Select through** (⇧M) is in the row above the canvas and works with Move too. M goes back to one
  layer.
- **The editor says layer for a slice and size for a level.** The file and the MCP tools keep `slices`
  and `levels`. The list shows the layers in the file's order, whichever side you draw on.
- The canvas keeps its size and zoom whatever you select, and the frames below are as high as you
  drag their upper edge.
- A sprite's picture in the list shows all of it, so one whose front layer is empty is not blank.
- The tool rail is in groups, Move and Select first, with a pointer for each drawing tool. Tooltips are
  shorter, and _How dab works_ is rewritten.
- _Mirror…_ on a selection can keep either half.
- `voxelsOf` has the sprite's parts in it.
- `read_sprite` leaves out a palette, variants or animations that a part or a level shares.

### Fixed

- Circles and ellipses had a single pixel sticking out at each end.
- A pencil stroke that began on a cell of its own colour could not be undone.
- Safari's Adaptive Dark Mode darkened the light colours in the palette.
- The palette called a colour unused when only another layer was drawn in it.
- The menu on the sprite's own row changed the part in hand.
- The parts under the frames went away while a layer behind the front was in hand.
- Dragging over the editor selected its labels and pictures.
- A part's name was cut short by the name of the sprite it borrows.

### Security

- With `server.cors: true` in a project's Vite config, any page open in the browser could read and
  change its sprites. `/__dab/api` and MCP now refuse other sites.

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

[Unreleased]: https://github.com/eetu/dab/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/eetu/dab/compare/v0.2.8...v0.3.0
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
