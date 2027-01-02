# dab — repo overview

A pixel editor for character-grid sprites (rows of characters + a palette). Its
first customer is `../scene`'s neon-drive visualiser, but the format and the tool
are general. Sibling apps: `../scene` (consumer), `../nib` (whose canvas gesture
vocabulary this follows), `../raspi` (deploy).

## Layout

```text
core/        the format, its validator, and every pure operation on a sprite.
             One module per concern in src/ (format, tree, validate, geometry,
             blocks, colour, rotation, perspective, flatten, shapes, form, frames,
             palette, cycles, levels, parts, pieces, carry, rebase, image, json, read),
             re-exported by index.ts; patch.ts, mapper.ts, sample.ts and
             surface.ts are shared between them and stay off the surface. A test file per
             module; node-only. Imports name their `.ts` files, so its build is
             plain ESM. Published as `@anarkisti/dab/core`.
frontend/    the editor — Vite + Svelte 5 (runes) SPA, browser-mode vitest.
             src/lib/editor/ is the store, one module per concern, layered so
             imports only point down: state → tree → selection → history → the
             verbs (drawing, blocks, turn, perspective, frames, palette,
             variants, cycles, animations, parts) → document. src/lib/editor.svelte.ts is its
             public surface; commit and the other shared helpers stay among
             the modules.
cli/         @anarkisti/dab, the published package (0.x): `dab mcp`, an MCP server
             over core for a model to read, render and draw with; the Vite
             plugin serving the editor and a sprite folder in a dev server; and
             `/core`, core itself, for a game to draw sprites with. Released by
             `just release X.Y.Z` (cli/CLAUDE.md).
schema/      sprite.schema.json — the format for consumers, beside FORMAT.md (the
             prose). core's schema test holds it to validateSprite both ways; a
             rule the schema cannot say is listed in both places.
backend/     axum binary: serves frontend/dist with an SPA fallback, plus /status.
             No store and no upload route — the editor reaches the disk through
             the browser, so the server never sees a sprite.
```

## Conventions

- **The format is the contract, and core reads it.** A cell's colour is
  `variant?.[ch] ?? palette[ch]`, with `.` transparent; an assembly is the walk
  in core's `standing` (behind-parts, own grid, the rest; a `use` or flipped part
  a leaf), which `layers` reads a slice of and `solidsOf` all of. The editor, `flattenSprite` and a game all draw through that walk:
  a game takes `@anarkisti/dab/core` (pure, no DOM, no dependencies of its own)
  rather than writing a reader, so a format change ships with the reader that
  draws it. 0.x: core's surface may change between minor versions.
- **The format may break.** Every consumer is in-house (`../scene`,
  `../nahkarele`), so a format change is designed on its merits and the readers
  and the files they hold are migrated with it — "an old reader still draws
  it" is not a constraint to design around.
- **Nothing about a character is reserved.** Recolouring is expressed as named
  palette variants that override the entries they name and inherit the rest. The
  first cut of this format had `N`/`n` reserved for a "neon" pass with a hardcoded
  dim factor and one project's magenta/cyan defaults — that was one app's identity
  living in a general format. A key is one printable ASCII character: a row is
  counted in characters, and outside ASCII one character is two code units or
  two tokens.
- **What one variant alone has is its decals** (`decals.ts`): grids of the variant's own, in the palette's
  characters and colours that only the variant names, laid on the drawing by `rowsIn`. Before them the
  drawing held a character per rust spot that every other variant had to paint as the body round it, and
  anyone drawing with the wrong one of two equal swatches broke a variant they were not looking at. A decal
  over `.` is not drawn, so the shape is the same in every variant and nothing that reads shape asks for one.
  Whatever rewrites a grid goes through `mapGrids`, which takes the decals along; `decals.test.ts` holds each
  operation to giving the same result whether decals are baked in before it or after (`inVariant`).
- **A colour may carry alpha**: `#rrggbb` or `#rrggbbaa`. Eight digits rather
  than a parallel alpha map, so `variant?.[ch] ?? palette[ch]` stays the whole
  rule — a canvas takes that string as it is. Opaque is written the short way,
  so nothing gains digits it does not need and old files are unchanged.
- **A part is a sprite.** `SpriteBody` is the shape a sprite and a part share, so
  `setPixels`, `resizeSprite`, `addFrame` and the rest apply to a part with no
  second implementation. A part adds only where it sits — and either its own
  pixels or a `use` naming another sprite. Inline for composition, which is
  intrinsic to one subject; `use` for reuse, which is a link.
- **One document, a selected node.** `editor.path` names the part being drawn,
  and every mutation goes through `withNode`, so the tools keep knowing nothing
  about parts and a door drag stays one snapshot of the whole sprite. This is
  also what keeps the MCP server (`cli/`) a thin wrapper over core: path
  awareness lives in core, not in the editor.
- **A model draws through a local `dab`, which owns the folder it is run in.**
  Sprites live in their consumer's git repo (nahkarele's `src/lib/sprites`) and
  are built into it, so the server runs where they are rather than on the Pi.
  nib's shape — the core in Rust, run as WASM in the editor and natively in a
  server holding the files — was weighed and declined: it is a rewrite of core,
  it moves the sprites out of the repos that build them, and the Pi (1 GB,
  services capped at 64–96 MB) is no place for Node. Every read hands out a
  version, a hash of the bytes on disk, and every write must quote it, so a
  save in the editor is refused rather than overwritten. Every write goes
  through core's validator and writer, one call one write. Text is the
  working representation, ruled in tens because a model miscounts a 54-wide
  row; renders are for looking, about 512 px, since image tokens are not free.
- **Palettes are local to a node.** Inheritance would make a cell's colour
  `variant?.[ch] ?? palette[ch] ?? parent.palette[ch]`, and the one-line rule is
  the thing this repo is built on. The editor closes the gap instead.
- **A level is the subject at another size, in step with the sprite.**
  `levels: [{ name, …body }]` beside the sprite's own grid, which is the nearest
  size. A key rather than files named `deer@far`: the step is the point — a
  frame added to one size and not the other is a consumer reading past the end
  — and only one document with one undo stack can keep it. So a level has the
  sprite's frame count, plays the sprite's animations (it carries none) and has
  no parts; every frame verb writes every level, and the editor commits frame
  and animation edits to the sprite (`commitShared`) from wherever they are
  pressed. A level is addressed like a node, `["@far"]`, so every tool works on
  it unchanged — which is why a part's name may not start with `@`. A new level
  is derived (coverage down, Scale2x/3x up, no new colours) and then drawn over;
  which size to draw at what distance is the consumer's, as timing is.
- **A slice is the subject a voxel further back, in step with the sprite.**
  `slices: [{ frames }]` behind the sprite's own grid, which is the front — so a
  flat reader draws the face it shows, and a game reading a model stacks the rest
  behind it (`voxelsOf`). Depth is its own axis rather than a reading of the
  frames: a sprite's frames meant time to the play button and depth to the 3D
  view at once, and one of the two was always nonsense; now a frame is a moment
  everywhere, and a model can move. Nested frames (`frames[f][z]`) said the same
  thing and would have changed the type of `frames` in every module that reads
  it; slices beside the frames are the level pattern again. Unlike a level, a
  slice is only frames and their decals (and perhaps a name): its size, palette, variants and
  animations are the sprite's, because it is the same grid further back — one
  palette colours the whole thing, and a cell's colour is still the one-line
  rule. So the colour
  verbs land on the sprite while a slice is in hand (`commitColours`), and the
  operations that rewrite pixels by colour or move the canvas carry every slice.
  Frame verbs write every slice, as every level. Addressed like a node, `["#1"]`
  right behind the front, so every tool works on it unchanged — a part's name may
  not start with `#`. A new slice is a copy of the one in front of it, to draw over.
  A slice's `name` is only a label in the tree and the tool listing; its path stays
  its place, because a slice's identity is how deep it is, and a name in the path
  would let renaming break what a consumer holds. The front's own name is `front`, so that
  `moveSlice` and `removeSlice` can take the sprite's own grid as any other (`slicesOf`, `madeOf`).
- **A row or a column goes in or out of everything at once** (`addLine`, `removeLine`): every frame,
  slice and decal, the parts past it moving on. The menu item pointed at says which (`MenuItem.aim`), and
  the stage is then the sprite as it would be (`art`, `withLineAt`), the rest of it where it was.
- **One solid, three ways to cut a file.** `recutSlices` cuts the slices anew along another axis
  without moving a voxel; `stackSlices` only says which way the slices as drawn go. Where a cut's
  cells lie in the box is `cuts.ts` alone, which `voxelsOf` reads too. A slice's name goes with the
  slice it named. Parts go with the cut, which needs the sprites they borrow to be there
  (`uncuttable`, `resolve`); a sprite with levels is not cut, as they are of the grid as it is.
- **A part in depth begins on a slice of its parent** (`z`, any integer) and its own slices go on
  from there. One with pixels of its own is sliced the way its parent is; a borrowed one is cut to go
  that way as it is read (`spanOf`, `gridIn`), so a seat drawn from above stands in a car drawn from
  its side. A slice has no parts: what is put on one is the sprite's, at that `z` (`partHost`). The
  canvas shows what stands on the slice in hand, and a part in hand whole (`shownOn`), on the slice it
  begins on (`stageSlice`).
- **Turning is the editor's, the cut is the file's.** `editor.sprite` is the sprite as drawn from
  `editor.side`, any of six (`drawnFrom`, `core/src/sides.ts`), so every tool draws on it unchanged;
  `editor.cut` is the side its file has it from, and the slices' names. Turned (`turnTo`), nothing is
  committed, dirty or saved. **What leaves the editor is `asFiled()`, what comes in goes through
  `loadSprite` or `putBack`**: `editor.sprite` written as it is would turn every row of a file.
  Undo keeps the side of each step and shows it from the side looked at now. What needs the file's
  own grid (a level) asks `turnedAway`; parts are placed from any side, and the file's slices are
  changed from any, by `editLayers`. Cutting the file another way is an
  edit of its own (`cutFileFrom`, the MCP's `recut`).
- **A sprite in depth turns on the stage** (`space.svelte.ts`, `Turned.svelte`): from one side to the
  next, or held between them to look at. Let go near a side, it turns to that (`letGo`).
  `face` turns it with the turn shown, `turnTo` at once. The axes (`AxisControl.svelte`) lie over the
  canvas, so a fit keeps clear of them.
- **Cut open in 3D, the flat stage lies on the cut.** The look has no perspective, so one CSS matrix
  (`layNow`, `gridOn`) puts the stage on the plane of the slice in hand, with all that is drawn over
  the art, and `spotAt` in `Canvas.svelte` goes back through it. A tool never asks how the sprite is
  turned: it gets a cell. The pane has every press, on the cut for the tool and beside it to turn;
  `Turned.svelte` is only the picture, and the outline that moves the cut. Going to another slice
  cuts there (`space.cut`). `zoomView` and `panView` move whichever is in sight.
- **The slice looked at and the part in hand are two things.** `stageSlice` is the one the canvas and
  the cut are at, and `lookAtSlice` alone goes to another: `<` `>` and the outline (`CutLine.svelte`)
  end there, and a part in hand stays in hand and in place (`editor.looked`). What moves a part in
  depth (⌥↑ ⌥↓, its `z`) has the slice stay (`holdSlice`). A part is drawn on only at the slice its own
  grid is on (`offSlice`).
- **There is one cut** (`space.cut`, `sectionNow`), at the slice the canvas is at and from the side it is
  drawn from. The canvas in 3D and the 3D panel both show it, so what sets it (`cutFrom`) is above the
  canvas, and the panel has only its picture and the same outline. Its choices are states, Off among
  them, as in the header: a button that says what it would do reads as an action. Front, Top and Side are
  not the axes' over again: in 3D an end of the axes turns the view square on to a side, and these
  leave the view where it is.
- **What is set for the canvas is in words, in a row above it** (`DepthBar.svelte`): the marks and the
  mirror for any sprite; for one in depth the slice looked at (`<` `>`) and the cross-section, then what the
  thing in hand has: a part its slices (⌥↑ ⌥↓) and transparency, anything else the slices either side and
  select through. Not in the header, which is full, nor in the 3D panel, which
  starts folded; and a row, not a bar over the canvas as a mode has, because it is there all the time
  and would hide the cells under it.
- **Nothing that is picked moves the canvas.** The row above it is always there, one line of one height:
  what has no use now is greyed, and in a narrow window words give way to icons (`data-tight`). The frames
  below are as high as their edge was dragged to (`panels.dock`, `DockEdge.svelte`) and scroll within that,
  as what is in them goes by what is in hand.
- **A tool's other keys are listed with it** (`TOOLS`, `more`), and said in three places: its
  tooltip, the help, and one line under the canvas while it is in hand (`toolMore`).
- **Two colours are in hand** (`editor/inks.ts`): `editor.ink`, and `editor.ink2` for as long as ⌘ is held
  (`editor.second`; Ctrl off a Mac). A stroke keeps the one it began with. X swaps them, as in most pixel
  editors. The right button, which elsewhere draws with the second, is the menu here unless Settings says
  otherwise (`editor.rightDraws`). What draws asks `inkNow()`, never `editor.ink`.
- **⇧ while drawing makes it even, ⇧ with a tool's key is the tool's other way.** A square, a circle, a line
  at 45° or straight on from the last point (`strokePoints`, `beginStroke`), as in `../nib`; and ⇧R and ⇧O
  filled, ⇧G every pixel of the colour (`ToolEntry.other`, `editor.other`), as ⇧M is Select through. The key
  alone is always the tool's own way, and the rail's icon shows which. A tool has no options panel: its size
  (`editor.brush`, `[` `]`) and its ways are in its right-click menu on the rail.
- **The tool in hand shows at the pointer, and stays in hand.** Fill is not let go by a fill or by going to
  another slice, as the same fill on slice after slice is a use of it. So a press says beforehand what it
  will do: a cursor per tool (`cursors.ts`), and the cells a fill would take (`fillPreview`). For one fill, a
  tool's key held lends the tool and gives back the last one (`hold.ts`).
- **The rail goes by groups** (`TOOL_GROUPS`): Move and Select first, as in `../nib`, then what
  draws, shapes, guides, the view. What only changes how a tool works on a sprite in depth is a switch
  in the row above the canvas: Select through (⇧M) is one, for Select and Move alike. M always selects
  on one slice; Select's icon and its letter show which it is.
- **What is selected shows from any side** (`SelectionBox.svelte`, `edgesOf`): its extent as a dashed box, as
  thick as the slices it takes. On a cut the flat stage has the outline, so the box is drawn there only
  when it goes through.
- **The part in hand is seen through what is before it** in both 3D pictures (`partNow`, `throughTo`): the
  same picture of the part alone, mixed over the whole's by `panels.clear`, the slider in
  `DepthBar.svelte`. Where nothing covers it the two are
  alike, so its colours stay, and a tint says that something does.
- **Mirroring is of the thing, not of a tool.** One switch (S, `editor/halves.ts`), by node, over the
  thing's own halves (`Halves`, `core/src/mirror.ts`) however it is cut, kept beside the file as marks
  are. Only the cells an edit touches go over, so what differs stays, and the file has both halves as
  drawn. What draws ends in `onBothHalves`; what lifts and puts down goes through `editor/lift.ts`,
  where an image is a block of its own cells that goes the other way. A new edit to cells uses one
  of those two, or it is not mirrored.
- **An edit both can make is one function in core.** The editor and the MCP call the same
  `mirrorSide`, `mirrorCells` and `flipBody`, so a person and a model get the same result and a fix reaches both.
  A side in them is the thing's own (`Side`, `mirror.ts`), whichever way its slices are cut.
- **A rebase is three files and no memory.** `rebase` (`core/src/rebase.ts`) takes the art the hand began
  from, the hand's and the new art, and settles each node, cell, colour and place by itself: what one side
  alone changed is that side's, what both changed is the hand's unless told, and every clash is reported.
  Nothing in a sprite says it was generated, so a script needs no more than to write its art to another file.
  An edit goes where what surrounded it is found again, along the grid and across the slices, only as far as
  the grid grew. A recoloured cell is paint, and the new art says whether there is a cell to paint: in a
  sprite in depth it goes in or out with the surface it was on (`surface.ts`), since a hull a voxel thicker
  would bury it, and where there is none it is left out and told. Where the hand changed a size or a count and the art is new too, it refuses: which cell was
  which is then a guess.
- **A colour cycle is generated variants, one per phase.** `name 1` … `name n`,
  each naming only the characters it turns, so the format gains no key and a
  consumer no rule. A `cycles` key with a rate was the alternative and put timing
  in the file, which is the consumer's. A cycle is read back off the variants
  (`cyclesOf`: consecutive phases, each phase 1 turned that many places), never
  stored. Phases hold colours, not references, so every palette edit runs
  `refreshCycles` — and a palette edit that drops or renames a character carries
  it through every variant, or the file fails to load. The play head walks frames
  and phases together, so a single frame whose colours cycle plays.
- **While a variant is shown, the palette panel is that variant** (`handVariant`): a swatch shows what
  the canvas paints, and a colour changed there is the variant's (`recolour`). The palette's own colour is a
  strip at the swatch's edge, only where the two differ (`changedChars`), and slides out while C is held
  (`peek.svelte.ts`). A second list of colours for the variant put the ring of the colour in hand on one the
  canvas was not painting. What is about the characters themselves (add, remove, rename, order, material,
  sending to parts) stays the palette's, and so does a cycle on screen, whose colours are worked out.
- **With decals in hand the tools draw on them without knowing** (`editor.decals`, D): `rowsNow`, `drawnOn`
  and `putOn` in `tree.svelte.ts` give and take the shown variant's decals as if they were the drawing
  (`decalsOf`, `withDecals`), and MCP's `variant` does the same in `applyPlan`. What a tool aims by is what
  is seen (`rowsShown`). A turn and the perspective brush refuse, as they would resample two grids apart.
- **Which frame a part shows is runtime state, not authored state.** Shown
  frames, visibility and the previewed variant are editor state and are never
  written; a door that has fallen off is the consumer not drawing that part.
- **What plays is the whole subject.** Every tool with layers or bones shows
  and plays the assembled thing — Aseprite's frames are all layers, Spine's
  animation is the whole skeleton — and the parts are detail under it, not
  something you switch to. So a part with nothing chosen plays along: its own
  animation of the name being played if it has one, on the one play head,
  otherwise the subject's frame, as far as it has frames. A deer whose
  legs are parts walks when you step or play the deer, the way the export, a
  flatten and a consumer draw it. The frame being drawn is the subject's only
  when its strip is the subject's length — the subject, or a part lifted out of
  it. A part on a timeline of its own (a screen flickering on in a still TV)
  plays alone, and the subject stays on its first frame: its frame numbers
  name none of the subject's. The strip's thumbnails are the assembly at
  each frame for the same reason: a body on a row of identical frames hid
  the walk. A part's picker can still hold a frame, follow, or play another
  of its animations (the head grazing while the legs walk). Lifting a part
  carries the parent's animations, since it has the parent's frames, so a
  subject cut into parts plays exactly as it did.
- **The parts are rows under the strip — a dope sheet.** Each row says what
  that part shows at each of the strip's frames, by the rule the canvas draws
  with, numbered only where it is not the column's own frame (a hold, a
  shorter strip). Clicking a cell selects that part at that frame, which is
  how you get to the one leg pose you want to redraw; the canvas keeps the
  whole subject, the strip then the part's own frames. It folds away.
  A cell's menu says which frame the part shows there (`setCel`): a step of the animation the part plays,
  so an edit of the file, and one of its own is begun from what it shows if it has none. Its run is written
  out as long as the sprite's first, or a part that goes round twice would change in two places. Where it
  plays none there is no step to write, and the part is held, which is the editor's alone.
- **Every frame operation remaps animations.** An animation left pointing past the end of a
  shortened strip is a file that fails validation the next time it is opened —
  the same surprise `removeColour` avoids by erasing the pixels it orphans.
- **Sprite JSON is written one frame row per line** and Prettier is kept away from
  it in every repo that holds sprites — packing those short arrays onto one line
  turns the art back into a wall of quoted strings. The writer recurses, so this
  holds at every depth; a `use` part is written on one line, because a moved wheel
  should read as one changed line.
- **A reload must be undoable.** The draft in localStorage is what makes this
  tool safe to reload mid-drawing, but undo lives in memory and a reload empties
  it — so the restored work had nothing behind it, and reloading was the one
  gesture that made a change permanent. The last state on disk is therefore
  remembered alongside the draft, and Revert goes back to it. Remembered rather
  than re-read from the file, because after a cold start the folder's permission
  is normally gone. A sprite that has never been saved has no baseline, and the
  button says so rather than disappearing.
- **The regions are the family's, not this app's.** Navigate left (what exists:
  one tree, below), Surface centre, Subject right (the
  sprite panel, its palette and variants), the tool rail beside the Subject panel
  it feeds, the timeline across the bottom, outcomes
  in the status bar with the region toggles at its right end. A person who has
  used `../nib` should not have to find anything twice, which is worth more than
  any local argument for a different column. The Subject panel follows the
  SUBJECT, never the tool: select is the most-used tool and has no settings, so
  a "tool options" panel would read broken every time you press V.
- **Navigate is one tree: the folder's files, the open one unfolded.** Its
  levels (`@far`) and parts sit under its row, where it is in the list, and a
  document not in the folder (new, flattened, the demo) stands above the files.
  This was two tabs, Parts and Folder, as the family's Navigate rule has it,
  and it read as two brains: the tree on one tab belonged to the row lit on the
  other. Godot and Unity keep files and scene apart because a scene is built
  from many files; a sprite is one file and its parts are inside it. Only the
  open file unfolds — peeking into a closed one would show rows that look
  drawable and are not, which is the split again inside one list.
- **On screen a slice is a layer or a section, a level a size** (`sliceWord`, `nodeName`, `gridName`).
  A layer is a slice of the file, its own grid layer 0. From any side but the file's, what `<` `>` go
  through are sections, as they go across the layers or count them from the far end. The code, the
  format and the MCP say slice and level.
- **The layers in the tree are the file's, whichever side is looked at** (`editor/layers.svelte.ts`):
  their number and order never turn with the canvas. They are dragged into another order
  (`landing.ts`, as the frames are), and picked from a side that goes across them, one turns the
  canvas to its own. One row, _Layers_, holds them, folded at first: a car has dozens, and `<` `>` go
  through them without it. Folded with a layer in hand, the row is lit and says which.
- **A sprite's thumbnail is all of it, seen from its front** (`paintFront`), as the front grid of one in
  depth may be empty.
- **Folders in the sprite folder group the list.** A file's identity is its path
  (`cars/saab.json`, `core/src/folders.ts`), and its name is what it is called.
  The top folder's files come first, then each folder under a heading, folded
  until opened; opening a sprite unfolds its own. A new, renamed, duplicated or
  detached sprite stays in the folder of what it came from. `use` stays a bare
  name (`usedFile`), so moving a file breaks no other: only code that imports it
  by path has to follow. A move is a write and a delete, as a rename is.
- **An animation is a lane under the frames it names, and "animation" is what it
  is called.** The old arrangement was a row of frames with a column of clips
  beside it, each listing its frames again as chips: three reading directions for
  one subject, and the only link between "1 2 3" and the thumbnails was matching
  digits by eye. Aseprite puts the bar over the frames it covers, and position
  answers it instead. The bar is a cell per frame rather than a span, because a
  run here is an arbitrary list — a gap is a hole in the bar, a hold is a cell
  with two numbers in it, and numbers appear only when the run does not simply
  play in strip order. Click a cell to add or drop that frame, drag to sweep a
  run (one undo entry, since the sweep commits on release). The word: Godot,
  Unity and Spine all say "animation" for the thing a consumer asks for by name,
  and `../scene` already uses `Clip` for a piece of video. Files written as
  `clips` are still read — `fromJson` renames the key on the way in, at every
  depth, and the next save writes `animations`.
- **A bar says which frames; a sequence says in what order.** The lane's cells
  answer membership — click one to put a frame in or take it out, drag to sweep a
  run — and position cannot express "1 3 2" or a hold, so a run that does not
  simply play in strip order also shows its STEPS: a row of draggable chips in
  playing order, under its bar. The selected run shows them too, which is what
  clicking a lane's name is for (double-click renames, the deeper action behind
  the obvious one). A step is a position in the run, not a frame: two steps can
  name one frame, and that is what a hold is.
- **Reordering is the PLATFORM's drag and drop, as `../nib`'s layer list does
  it.** `draggable`, `dragover` reading which half of the target the pointer is
  over, `dropbefore`/`dropafter` markers, `dragend` to clear — the same names and
  the same shape as the sibling, so one app teaches the other. A pointer-driven
  version of this worked in Chrome and did nothing in Safari, which was the hint:
  Safari was already trying to start a native drag on the press, took the
  gesture, and stopped sending pointermoves. Doing it the browser's way is less
  code and brings the drag image, the cursor, Escape-to-abandon and edge
  autoscroll with it. Two deviations from nib, both because a thumbnail is not a
  text row: the marker is drawn OUTSIDE the box, since opaque art to within 3px
  of the border swallows an inset bar; and the app's own file-drop handlers guard
  on `dataTransfer.types` including `Files`, or every frame moved two places lit
  the whole window as a drop target.
- **What is carried is an index, and it lands in its own kind.** A frame drags in
  the strip, a step within one run; `dragOver` calls `preventDefault` only over
  something the lifted thing can land on, so the cursor refuses the rest without
  a word from us. `moveFrame` carries every animation's indices through the same
  permutation, so the runs follow the art. One drop is one undo entry.
- **The strip is pictures; the numbers live where a sequence needs them.** A
  thumbnail says which frame it is better than a label over the art does, so
  there is none — the play head is a dot in the corner (accent on the border
  already means selected, and the two are often different frames). Numbers stay
  on the lane cells and the step chips, because a run has to name frames to say
  "1 2 3 4 3 2"; pointing at a step lights the frame it plays, which is a better
  link than a number on every thumbnail forever.
- **The onion skin is tinted, not merely faint.** It answers the one question
  playing and the thumbnails cannot: does this frame line up with the last. A
  ghost drawn in the art's own colours can be read as the art — and after
  Duplicate, where the frame behind IS the same drawing, it is indistinguishable
  from it. So the previous frame is washed toward a cool blue (`ghost` in
  `render.ts`, beside `dim` and `outline`), the way every animation tool since
  the lightbox has done it. It keeps out of a turn: the mode rebuilds the frame
  from pristine art at every tick, and a ghost under that reads as part of what
  is being turned.
- **A slice has a neighbour each way** (`neighbourSlices`, ⇧N, apart from the onion skin because a
  sprite can have frames and slices both): the one before in the same blue, the one after in green
  (`ghostNext`). Under the art, so they show where the neighbours reach past it.
- **A mark is a place in the thing, not on a slice** (`editor/marks.svelte.ts`): `spotIn` finds its
  cells again however the slices are cut. Marks are the desk's, kept per file in `localStorage`. An
  edit that moves the art on its grid moves them by the `along` it gives `commit`, which undo and
  redo run too.
- **The surface plays; there is no second canvas.** P (or the strip's ▶) puts the
  canvas in the play mode: the run walks, the grid, ants, part boxes and onion go
  away, the tools are inert, and what is on screen is what a consumer draws.
  Escape or P stops and puts back the frame you were drawing. A separate preview
  pane is a second renderer of the same assembly that has to be kept in step and
  is one bug away from showing a different frame from the strip — and it was
  furniture: always on screen, seldom looked at. One frame number,
  `shownFrame`, is what the canvas, the strip and the bar all read. fps lives on
  the bar over the surface, because it is the number you change while watching.
- **The loupe is a size window, not a magnifier.** The family's loupe magnifies
  pixels under a picker; dab's does the opposite, because the thing a canvas at
  ×29 cannot tell you is how the art reads at the size a consumer draws it — where
  a sign turns to mush and a one-pixel highlight vanishes. It sits in a corner of
  the surface, plays when the surface plays, and its zoom is a knob because ×1 of
  a 16×16 wheel on a 4K display is a postage stamp. It can never take more than
  two fifths of the pane: a window that covers the drawing is not a second opinion
  about it, so a zoom that would is refused, said in the accent, with Bigger
  greyed rather than doing nothing.
- **The 3D panel is the other second opinion.** A sprite with slices is a model
  (`voxelsOf`; korpi's), and the one thing a column of slices cannot say is what
  they make. So a panel of the Subject column, under the colours, shows them
  stacked, from any side, at the frame on the strip, following every stroke,
  variant and hidden part as it lands — the whole subject, whatever part or slice
  is in hand, as playing shows the whole. A sprite without slices has no panel. It answers what the canvas cannot
  rather than drawing the same frame twice, which is why it is not the second
  canvas the surface rule refuses. A panel rather than a floating window: it is a
  view of the subject, so it lives where the subject is described, and folding is
  how a rail already makes room — it starts folded. It fills the column at whole
  pixels a voxel; a drag in it turns it, and where it looks from is the desk's.
  Cut across (`Section`), the half toward the viewer is gone whichever way it is
  turned, and its layers are counted as the slices from that side are, so what is
  seen in there has a slice's number.
- **The backdrop is dark or light, and so is what is drawn over the art.** It goes by the theme
  until one is picked (`theme.svelte.ts`), so a light chrome may have a dark one: whatever shows
  against the art takes its colours from `backdrop.css` (`--ground`, `--line`, `--aid`, `--said`),
  never the theme's, and white over the art has a shade under it on light (`tint` in `Canvas`).
- **Prefs are the desk, document state is the drawing.** Tool, brush sizes, onion,
  grid, fps and backdrop persist globally (`sprite-editor:prefs`); the chrome — folded
  panels, hidden regions, the loupe's state — lives beside it
  under `dab.chrome`. Both survive a reload;
  selection, variant, animation and the play head are per-document
  and reset in `loadSprite` — opening sprite B must not carry sprite A's view.
  Zoom/pan deliberately persist nowhere: auto-fit is the right answer after a
  reload.
- **An export is what the canvas shows, indexed.** PNG of the frame on screen,
  GIF of the run the play head walks (a cycle's phases included), each pose
  flattened as posed — hidden parts out, the colourway on screen baked in — into
  one colour table. Nothing is quantised: a sprite already is a palette and a
  grid. The encoders are core's and carry no dependency (zlib is the platform's
  `CompressionStream`); GIF's alpha is on or off, so the dialog says so when
  there is glass to lose. The JSON stays the working format.
- **Files are edited in place**, by one of two routes. A dev server running
  dab's Vite plugin, `dab edit`, or `dab mcp` once the model opens the editor,
  SERVES its sprite folder at `/__dab/api` (`cli/src/api.ts`):
  any browser, no picker, and every write quotes the version it replaces, so a
  file the model rewrote is a question ("Overwrite?") rather than a loss — the
  one save that asks, because undo cannot bring the other version back. The
  served folder wins when present, and it is one project: a draft from
  anywhere else on that origin, the demo car included, is not restored over
  it, and neither the first-visit help nor the example opens.
  Otherwise the File System Access API: Chrome/Edge write back to the opened
  folder, other browsers get a download. That handle is persisted (IndexedDB) so a
  dev-server reload comes back where it was — the permission is not, so a
  re-grant click is expected after a cold start.
- **A served folder says when its files change, and the open one follows.**
  The API's `/events` feed announces each write with its version; the editor
  ignores its own (in flight, or already known) and takes anyone else's. A
  newer copy of the open file lands as ONE step undo takes back — a write from
  the model is never something that happened to you without a way back — but
  only when nothing would be lost: unsaved edits, a turn, a perspective brush
  or a float are kept, still based on the version they started from, so Save
  asks. Replacing held work silently is the one thing this must never do.
  With nothing open and nothing drawn, a file that appears opens itself: the
  person is watching for what the model makes. An open file gone from its place,
  with the same name and version in another folder, was moved, and is followed
  there.
- **The server and the tab come and go without each other.** `yarn dev` is
  stopped and started under an open editor, so neither relies on what the other
  was told: the files and their versions are the truth, and everything else is
  said again when the feed opens. The editor then lists the folder and follows
  what changed unheard (`refresh`, `follow` in App.svelte); the version an open
  file or a restored draft is based on is moved only by taking the newer copy.
  Every request names the folder it means (`?root=`), since the next server on
  the port may be another project's.
- **In a served folder the open file saves itself** (`saveNow`, `autosave` in
  App.svelte), so what a model reads is what the person sees and there is no
  unsaved state to tell it of: a refused write means they have drawn since, and
  `diff` shows what. It is only for a served folder, because only there does a
  write quote the version it replaces; a folder on disk and a download are saved
  when you say. It waits out a stroke, a turn and an open question, and it stops
  at a conflict: what is in the way is the person's to choose, Save over it or
  Revert to it. Revert otherwise goes back to the file as it was opened, which a
  reload of the tab keeps, or saving by itself would make every change permanent.
  The API has its own `Store` (`another`): the versions `diff` keeps are the ones
  a model has read, and an editor that saves this often would push them out.
- **Undo holds whole sprites, not inverse operations.** A sprite is a handful of
  strings, so a hundred of them costs less than the machinery for correctly
  undoing a flood fill, and nothing can drift out of sync with the document.
- **A move is a lift and a put-down.** The selection's cells are lifted out as a
  stamp, the frame is snapshotted once, and each step of the drag puts the stamp
  down on the cleared frame — so a whole drag is one undo entry.
- **A paste floats over the frame it lands on, and bakes when you do something
  else.** It uses the same machinery as a move, with the untouched frame as the
  base rather than the cleared one, so shoving a paste into place puts back what
  it was covering a step ago. Deselecting, selecting elsewhere or drawing lets go
  of it. And a stamp is matte: transparent cells are gaps, never paint, or the
  empty corners of a box selection would rub holes in whatever it was dropped on.
- **Several parts are picked; one is selected.** `editor.picked` is the set the
  arrows (with any tool) and Move's drag and ⌫ act on, and `editor.path` — always in it — is
  the one the tools draw on, since drawing on five grids at once means nothing.
  Shift adds and removes, a plain click goes back to one, Escape lets go of the
  set before it lets go of pixels. Removing the set does not confirm: undo puts
  it back, and only what undo cannot take back asks first.
- **Move (V) takes what is under the pointer; Select (M) draws a box.** As in every
  editor with the two. Move's one press picks a part, or where there is none a shape,
  and carries it; a double-click goes deeper (part, shape in it, colour), a press on
  nothing lets go, and a box from there picks what it touches. Select never changes
  the node in hand. The hover tint shows what Move would take before it does.
- **The arrows move what is in hand, and only that:** the selection, else the parts picked. They never
  step frames, which `,` and `.` do; a key that did either by what was selected was pressed wrong both ways.
- **A selection belongs to Select and Move together.** What one boxes the other
  carries. Anything that selects arms Select unless one of them is (`setSelection`),
  and arming another tool lets go of the selection (`setTool`), baking a paste. A marquee left behind under the pencil was state nobody was
  looking at that the arrows and ⌫ still answered to. With nothing selected, copy
  and cut take the whole frame, and a paste with nothing selected lands where its
  block was copied from — so copying a frame onto the next is ⌘C . ⌘V. A float
  belongs to the frame it was lifted on: stepping away hides its cue, and a nudge
  on another frame bakes it rather than stamping its base over that frame.
- **A selection is cells, and which grids they are of is asked when a verb runs** (`gridsNow`): the
  one in hand, or every slice with `editor.through` (⇧M), and that only with Select or Move in hand
  (`goesThrough`), so the pencil's ⌘X is of its own slice. The verbs in `blocks.svelte.ts` lift,
  clear and put down a list of grids, and a float holds a `Lift` for each. A cell picked by colour
  holds the colour (`selection.cells`), and a grid with another there keeps it (`takes`). Going
  through, a shape or a painted cell is looked for in every slice (`rowsInSight`), those slices are
  drawn dimmed under the one in hand, and stepping between slices keeps the selection and the float.
  A turn refuses, since it finds the colours it adds one grid at a time.
- **Only a paste says it is floating.** A move and a turn both carry a base the
  block was lifted out of, so there is nothing under them to lose; a paste is the
  one sitting over art that is not its own. It is said twice — accent ants where
  the block is, an accent chip in the status bar naming the state and offering
  Drop — because the ants say where and the chip says what. Accent is unclaimed
  on the canvas (blue says which node, white says what is selected), and the chip
  goes ahead of the message, away from the region toggles: it is about the
  document, they are about the furniture.
- **Turning is a mode, and it may invent colours.** Nobody knows the angle they
  want until they see it, so it previews live on the real canvas — a dialog would
  have to show its own, and a rotated door says nothing without the car under it.
  Every angle re-samples the PRISTINE source, never the last preview: turning one
  wheel five times costs 9, 4, 4, 1, 4 palette entries and climbs, where turning
  the original to five angles costs 9, 3, 2, 0, 0 and settles. Quarter turns skip
  the sampler entirely and are exact.
- **Three axes, and only one of them rotates.** `z` spins the art in the picture
  plane — a wheel — and needs corners the box did not have, so the node grows.
  `y` and `x` are HINGES: the art turns OUT of the picture and an orthographic
  view shows that as foreshortening, the same art `cos θ` as wide about the hinge
  line. So a hinge never grows the box (a door gets narrower, not bigger), the
  dial stops at 90° (past edge-on you are looking at the other face, which is the
  artist's to draw), and the sign does not matter — toward and away project the
  same. The hinge is a handle ON the art, like the rotate pivot, because the line
  a turn is about belongs on the thing being turned.
- **A turn is a session over frames, not one shot at one of them.** A door swings
  over the frames it is drawn on and the angles are not the same, so the mode
  stays open while you walk the strip: picking a frame keeps what the others were
  left at, coming back to one restores its dial, and Apply puts the whole session
  down as one undo entry. What is remembered per frame is the DIAL, never the
  pixels — every redraw re-samples the pristine art, which is the rule one frame
  always followed, now said in the plural. The strip marks a frame the session
  has angled with a dashed accent border: dashed because it is not its own yet,
  and cancelling takes them all back together.
- **A turn can write a RUN of frames, and name it.** Closed to open in four is
  the whole reason a door has frames, and doing it by hand is four turns of the
  same block. The frames stepper writes one frame per step from where the art is
  to the dial, each sampled from the pristine source against the palette the step
  before it grew — so the last frame is as clean as the first and the run costs
  what one turn costs plus change. They land through `insertFrames` (one remap of
  the animations after them, not one per frame) and get an animation naming the
  run, because a run of frames nobody named is the next three clicks. A selection
  cannot: it is floating, and a float has no frames of its own.
- **A blend that is not near an existing colour becomes one.** Indexed art cannot
  interpolate, so smoothing either invents entries or does not smooth. "Near" is
  OKLab distance, not RGB — green carries most of the perceived brightness and
  blue almost none, so an RGB metric merges the wrong pairs and the palette fills
  with duplicates nobody can tell apart. There are 69 characters in total, which
  is why the bar shows the cost before it is paid, and why running out reuses the
  nearest colour rather than failing.
- **Blending is in sRGB and premultiplied.** Linear light is correct for
  photographs and wrong here: hand-placed antialiasing is chosen in sRGB, so a
  generated blend has to sit where an artist would have put one. Premultiplied
  means an edge against nothing fades to transparent instead of toward a guessed
  backdrop — that guess is what makes a rotated sprite look right in the editor
  and wrong in the game.
- **A whole node grows to hold a turn, and never shrinks.** Only the current
  frame rotates; the rest are padded to the new size, never cropped, so turning
  frame 2 cannot quietly trim frame 1. A selection stays in its frame instead —
  it is floating, and growing the document from a marquee would be a surprise.
  A part keeps its CENTRE while it grows: the placement walks back by half the
  growth, or the art orbits its own corner as the box breathes with the angle.
- **Every transform is a back-map into one sampler.** `resample` (core's
  sample.ts) supersamples, blends premultiplied in sRGB and matches the palette;
  a turn, a hinge and the perspective brush differ only in where a result pixel
  comes from. A new transform is a new map, not a fourth copy of the loop.
- **The perspective brush is a stamp, not a transform of the node.** Deluxe
  Paint's mode: the clipboard laid on a plane (tilt, turn, spin, distance,
  pinned at an anchor where it is 1:1) and put down where a click's line of
  sight meets it. Each click is a finished edit and its own undo entry — a road
  is twenty clicks, and taking back the last should not take back the rest — so
  there is no Apply, and Esc only puts the brush down. Its crisp setting is
  COVERAGE (4×4 samples, the commonest colour among those that land on paint),
  not one sample per pixel: receding to the horizon a brush is thinner than a
  pixel within a few rows, and nearest-neighbour drops it where a hand-drawn
  road narrows to a line. The bar sits at the top of the pane, because what
  this brush draws — floors, roads — is at the bottom of the picture.
- **A parted node does not turn or flip whole — flatten is the door out.** Parts
  cannot rotate together: a borrowed wheel is another sprite's pixels, each part
  would invent blends in its own local palette, and per-part sampling fades every
  edge against nothing — a halo at each seam. `flattenSprite` bakes the assembly
  (same walk as the renderer, colours composited source-over in sRGB BEFORE they
  become characters, then rotation's reuse-or-allocate rule) into a flat copy
  that turns as one grid. The editor bakes the VIEW — shown frames, hidden eyes —
  because posing the parts is how you aim the bake; variants stay behind. The
  flat copy opens as a new unsaved document, so it works with no folder at all.
- **Browser tests set the viewport once, in the config.** Per-test
  `page.viewport()` calls resize the real window, and a resize while another
  file's module is still being fetched kills that fetch — it surfaces as "Failed
  to fetch dynamically imported module", an import that looks broken but passes on
  its own. Only the layout suite varies the viewport, because that is its subject.

## Working on this repo

- `./install-hooks.sh` once after cloning: a pre-commit hook that lints and
  formats what is staged. CI (`ci.yaml`) runs the whole of `just check` per
  side, and branch protection requires its `ci-gate` job alone.
- `just dev` — backend (bacon, headless) + frontend (vite) together, one Ctrl-C.
  `just ui` is the frontend alone, which is enough for editor work: nothing in the
  tool needs the backend.
- Ports: the backend takes `127.0.0.1:3060` (`DAB_BIND`), clear of scene's 3010 / 3020. `DAB_STATIC_DIR` points at the SPA build.
- `just check` — the whole gate (CI, when it lands, runs exactly this): format, lint,
  typecheck, test across the yarn workspace (core, frontend, cli)
  and the Rust workspace. Safe to run with `just dev` up: vitest keeps its
  optimized-dependency cache in `node_modules/.vitest-cache`, NOT the dev
  server's `node_modules/.vite`. Sharing it meant each side found the other's
  cache built by a different config, rewrote it, and the dev server answered
  `504 Outdated Optimize Dep` to module requests while re-optimizing — a browser
  tab that hangs or goes white while the server process looks perfectly healthy.
- `just shots [filter]` — **look at** the editor. Each scene in
  `frontend/shots/*.shot.ts` drives the app into one state and photographs it
  into `frontend/shots/out/` (gitignored). Deliberately outside `check`: the
  point is a picture someone reads, and a picture nobody reads is a slow test
  with an artefact attached. Add a scene when working on UI — every design bug
  this repo has had was found by looking (a control collapsed to a 2px line, a
  row overflowing, a marquee whose colour said the wrong thing), and none of them
  by an assertion. The rig (`shots/rig.ts`) has the mount, a drag/menu/click
  driver in CELL coordinates, and stock sprites, so a scene is about the editor
  rather than about inventing art. A scene still asserts the minimum that makes
  its picture mean something: a screenshot of a component that failed to mount is
  a blank rectangle, and a blank rectangle reads as a design decision.
- `just ui-on <folder>` — the editor on that folder through the built Vite
  plugin, as a consumer's dev server will serve it. Any browser.
- `just cli` builds `cli/dist/dab.js`, the plugin `cli/dist/vite.js` and the
  editor it serves. With the plugin in a consumer's dev server, MCP is over
  HTTP on port 3061 in EVERY project, so it is registered once
  (`claude mcp add --transport http dab http://localhost:3061/mcp`) and
  serves whichever project's dev server is running — one at a time, which is
  how drawing goes; a second dev server leaves the port to the first and its
  banner says whose it is. A port per project meant an MCP entry per project.
  Without a dev server, stdio: `claude mcp add dab -- node
<dab>/cli/dist/dab.js mcp --root src/lib/sprites`. Its `open_editor` tool
  starts the editor on port 3062, or the next one free, and opens the browser;
  `dab edit` does the same without a model.
- The backend needs no config to serve the SPA; `backend/.env` is read if present.
- The image: `podman build --target dab -t dab .` — scratch, the static binary
  and `dist/`, a few MB; it listens on `0.0.0.0:3060`.
- core is private. `yarn workspace dab-core build` exists so a type
  error in it fails a build, not to publish anything.

## Out of scope

- Layers. The format is one grid per frame, and the tools are built on that.
  Parts are not layers: nothing composites into the grid being edited.
- Free scale, sub-pixel offsets, tweening, bones. Turning came in because it is a
  different kind of thing from the rest of that list: it is an operation on
  pixels and leaves no trace in the file, where `flip` is a part PROPERTY and
  drags coordinate arithmetic behind it. Rotation as a part property would too,
  and stays out. A hinge turn scales one axis, which is the one place this line
  bends — it is a turn expressed as a scale, not a scale tool, which is why it
  has an angle and a hinge rather than a width.
- RotSprite. It exists to keep pixel art crisp when you cannot add colours; here
  you can, so supersampling covers the same ground for a few hundred lines less.
  If it ever lands it is also the point at which wasm would earn its keep — an
  8× upscale is 64× the pixels, where the present sampler is ~3ms on a node this
  format can hold and does not justify putting one operation outside core.
- Per-frame durations. A consumer's clock is its own. If they ever land, they
  land as Aseprite does it — a per-frame array, orthogonal to animations.
- Chained `use` references (a borrowed part is a leaf) and `flip` on a subtree.
  Both are additive later; neither is worth the coordinate arithmetic now.
- Resampling as a RESIZE. Resize crops or pads: "make it bigger" means a bigger
  canvas, not a blurrier drawing. Turning resamples — it has to, at any angle
  that is not a quarter — and a hinge turn resamples one axis. The difference is
  that a turn is a drawing operation with an artist behind it, crisp by default
  so it drops pixels rather than inventing colours, and the result is a starting
  point to draw over.
- A file store on the deployed server. The editor reaches the disk through the
  browser, and a model through the local `dab`; the backend exists to serve the
  SPA, not to hold sprites.
