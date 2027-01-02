# frontend — working here

How the editor behaves and why, and the traps of working on it. The root `CLAUDE.md` has the format.
Sections: [the store](#the-store), [sides and 3D](#sides-and-3d),
[tools and selection](#tools-and-selection), [colours](#colours),
[frames and playing](#frames-and-playing), [modes](#modes), [layout](#layout),
[files and saving](#files-and-saving), [traps](#traps), [checking](#checking).

## The store

`src/lib/editor/` is one module per concern, importing only downward (state → tree → selection →
history → verbs → document); `editor.svelte.ts` is the list of what components may call. A new verb
goes in the lowest layer that has what it needs, and is added to that list explicitly.

- **One document, a selected node.** `editor.path` names the node being drawn, and every mutation
  goes through `withNode`, so the tools know nothing about parts, and a door's drag is one snapshot
  of the whole sprite.
- Commit through `commit` (whole document), `commitNode` (the active node), `commitShared` (frames
  and animations: to the sprite when a level is being drawn) or `commitColours` (the sprite's
  palette while a slice is in hand). Writing `editor.sprite` directly is only for the rest of a
  gesture whose first step committed (`fresh = false`).
- **Undo holds whole sprites, not inverse operations.** A sprite is a handful of strings, so a
  hundred of them costs less than the machinery for undoing a flood fill, and nothing can drift out
  of sync with the document.
- **Prefs are the desk, document state is the drawing.** Tool, brush sizes, onion, grid, fps and
  backdrop persist globally (`persist.ts` `Prefs`, loaded and saved in `App.svelte`), and the chrome
  beside them under `dab.chrome`. Selection, variant, animation, play head, and what is hidden or
  held reset in `loadSprite`: opening sprite B must not carry sprite A's view. Zoom and pan persist
  nowhere, as auto-fit is the right answer after a reload.
- A mode (turn, perspective) gates the others in the UI, not by importing them: the modules would
  cycle.

## Sides and 3D

- **Turning is the editor's, the cut is the file's.** `editor.sprite` is the sprite as drawn from
  `editor.side`, any of six (`drawnFrom`), so every tool draws on it unchanged; `editor.cut` is the
  side its file has it from, and the slices' names. Turning (`turnTo`) commits nothing. **What
  leaves the editor is `asFiled()`, and what comes in goes through `loadSprite` or `putBack`**:
  `editor.sprite` written as it is would turn every row of a file. Undo keeps the side of each step
  and shows it from the side looked at now. What needs the file's own grid (a level) asks
  `turnedAway`; parts are placed from any side (`partHost`), and the file's slices are changed from
  any, by `editLayers`. Cutting the file another way is an edit of its own (`cutFileFrom`).
- **A sprite in depth turns on the stage** (`space.svelte.ts`, `Turned.svelte`): from one side to
  the next, or held between them to look at, and let go near a side it turns to that (`letGo`).
  `face` turns it with the turn shown, `turnTo` at once. The axes (`AxisControl.svelte`) lie over
  the canvas, so a fit keeps clear of them.
- **Cut open in 3D, the flat stage lies on the cut.** The look has no perspective, so one CSS matrix
  (`layNow`, `gridOn`) puts the stage on the plane of the slice in hand, and `spotAt` in
  `Canvas.svelte` goes back through it. A tool never asks how the sprite is turned: it gets a cell.
  The pane has every press, on the cut for the tool and beside it to turn; `Turned.svelte` is only
  the picture, and the outline that moves the cut. `zoomView` and `panView` move whichever is in
  sight.
- **There is one cut** (`space.cut`, `sectionNow`), at the slice the canvas is at and from the side
  it is drawn from. The canvas in 3D and the 3D panel both show it, so what sets it (`cutFrom`) is
  above the canvas. Its choices are states, Off among them: a button that says what it would do
  reads as an action.
- **The slice looked at and the part in hand are two things.** `stageSlice` is the one the canvas
  and the cut are at, and `lookAtSlice` alone goes to another: `<` `>` and the outline
  (`CutLine.svelte`) end there, and a part in hand stays in hand and in place (`editor.looked`).
  What moves a part in depth (⌥↑ ⌥↓, its `z`) has the slice stay (`holdSlice`). The canvas shows
  what stands on the slice, and a part in hand whole (`shownOn`); the part is drawn on only at the
  slice its own grid is on (`offSlice`).
- **The part in hand is seen through what is before it** in both 3D pictures (`partNow`,
  `throughTo`): a picture of the part alone mixed over the whole's by `panels.clear`. Where nothing
  covers the part the two are alike, so its colours stay.
- **The 3D panel answers what a column of slices cannot: what they make.** It is the whole subject
  (`voxelsOf`), whatever is in hand, at the frame on the strip, following every stroke, variant and
  hidden part. A panel of the Subject column rather than a floating window, because it is a view of
  the subject; it starts folded, and a sprite without slices has none. Its sections are counted as
  the slices from that side are.
- **Words** (`sliceWord`, `nodeName`, `gridName`): a layer is a slice of the file, its own grid
  layer 0. From any side but the file's, `<` `>` go through sections.
- **A slice has a neighbour each way** (`neighbourSlices`, ⇧N, apart from the onion skin because a
  sprite can have frames and slices both): the one before in blue, the one after in green (`ghost`,
  `ghostNext`), under the art, so they show where they reach past it.
- **A mark is a place in the thing, not on a slice** (`marks.svelte.ts`): `spotIn` finds its cells
  however the slices are cut. Marks are the desk's, kept per file in `localStorage`. An edit that
  moves the art on its grid moves them by the `along` it gives `commit`, which undo runs too.

## Tools and selection

- **Move (V) takes what is under the pointer; Select (M) draws a box**, as in every editor with the
  two. Move's press picks a part, or else a shape, and carries it; a double-click goes deeper (part,
  shape in it, colour), a press on nothing lets go, and a box from there picks what it touches.
  Select never changes the node in hand. The hover tint shows what Move would take.
- **The arrows move what is in hand, and only that**: the selection, else the parts picked. Frames
  step with `,` and `.`, because a key that does either by what is selected is pressed wrong both
  ways.
- **Several parts are picked; one is selected.** `editor.picked` is what the arrows, Move's drag and
  ⌫ act on, and `editor.path`, always in it, is the one the tools draw on. Shift adds and removes, a
  plain click goes back to one, and Escape lets go of the set before the pixels. Removing the set
  does not confirm: only what undo cannot take back asks first.
- **A selection belongs to Select and Move together.** What one boxes the other carries. Anything
  that selects arms Select unless one of them is (`setSelection`), and arming another tool lets go
  of the selection (`setTool`) and bakes a paste, or the arrows and ⌫ would answer to a marquee
  nobody is looking at. With nothing selected, copy and cut take the whole frame, and a paste lands
  where its block was copied from, so copying a frame onto the next is ⌘C . ⌘V.
- **A selection is cells, and which grids they are of is asked when a verb runs** (`gridsNow`): the
  one in hand, or every slice with `editor.through` (⇧M), and that only with Select or Move in hand
  (`goesThrough`). The verbs in `blocks.svelte.ts` lift, clear and put down a list of grids, and a
  float holds a `Lift` for each. A cell picked by colour holds the colour (`selection.cells`), and a
  grid with another there keeps it (`takes`). Going through, shapes are looked for in every slice
  (`rowsInSight`), and stepping between slices keeps the selection and the float. A turn refuses,
  since it finds the colours it adds one grid at a time.
- **What is selected shows from any side** (`SelectionBox.svelte`, `edgesOf`): a dashed box as thick
  as the slices it takes. On a cut the flat stage has the outline, so the box is drawn there only
  when it goes through.
- **A move is a lift and a put-down.** The cells are lifted out as a stamp, the frame is snapshotted
  once, and each step of the drag puts the stamp on the cleared frame, so a drag is one undo entry.
  A stamp is matte: transparent cells are gaps, never paint.
- **A paste floats over the frame it lands on, and bakes when you do something else.** Its base is
  the untouched frame, so shoving it puts back what it covered. A float belongs to the frame it was
  lifted on: a nudge on another frame bakes it.
- **Only a paste says it is floating**, as only a paste sits over art that is not its own: accent
  ants where the block is, and an accent chip in the status bar that names the state and offers
  Drop. Accent is unclaimed on the canvas (blue says which node, white what is selected).
- **Mirroring is of the thing, not of a tool.** One switch (S, `halves.ts`), by node, over the
  thing's own halves (`Halves`) however it is cut, kept beside the file as marks are. Only the cells
  an edit touches go over, so what differs stays. **A new edit to cells ends in `onBothHalves` (what
  draws) or goes through `lift.ts` (what lifts and puts down), or it is not mirrored.**
- **⇧ while drawing makes it even, ⇧ with a tool's key is the tool's other way.** Even is a square,
  a circle, a line at 45° or straight on from the last point (`strokePoints`, `beginStroke`). The
  other way (`ToolEntry.other`, `editor.other`) is ⇧R and ⇧O filled, ⇧G every pixel of the colour,
  ⇧M Select through. The key alone is always the tool's own way, and the rail's icon shows which. A
  tool has no options panel: its size (`editor.brush`, `[` `]`) and its ways are in its menu on the
  rail.
- **The tool in hand shows at the pointer, and stays in hand.** Fill is not let go by a fill or by
  going to another slice, as the same fill on slice after slice is a use of it. So a press says
  beforehand what it will do: a cursor per tool (`cursors.ts`), and the cells a fill would take
  (`fillPreview`). A tool's key held lends the tool and gives back the last one (`hold.ts`).
- **The rail goes by groups** (`TOOL_GROUPS`): Move and Select, what draws, shapes, guides, the
  view. What only changes how a tool works on a sprite in depth is a switch in the row above the
  canvas.
- **A tool's other keys are listed with it** (`TOOLS`, `more`), and said in its tooltip, the help,
  and one line under the canvas while it is in hand (`toolMore`).
- **A row or a column goes in or out of everything at once** (`addLine`, `removeLine`): every frame,
  slice and decal, the parts past it moving on. The menu item pointed at says which
  (`MenuItem.aim`), and the stage shows the sprite as it would be (`art`, `withLineAt`).

## Colours

- **Two colours are in hand** (`inks.ts`): `editor.ink`, and `editor.ink2` for as long as ⌘ is held
  (`editor.second`; Ctrl off a Mac). A stroke keeps the one it began with. X swaps them. The right
  button is the menu unless Settings says it draws with the second (`editor.rightDraws`). What draws
  asks `inkNow()`, never `editor.ink`.
- **While a variant is shown, the palette panel is that variant** (`handVariant`): a swatch shows
  what the canvas paints, and a colour changed there is the variant's (`recolour`). The palette's
  own colour is a strip at the swatch's edge, only where the two differ (`changedChars`), and slides
  out while C is held (`peek.svelte.ts`). What is about the characters themselves (add, remove,
  rename, order, material, sending to parts) stays the palette's, and so does a cycle on screen,
  whose colours are worked out.
- **With decals in hand the tools draw on them without knowing** (`editor.decals`, D): `rowsNow`,
  `drawnOn` and `putOn` in `tree.svelte.ts` give and take the shown variant's decals as if they were
  the drawing. What a tool aims by is what is seen (`rowsShown`). A turn and the perspective brush
  refuse, as they would resample two grids apart.
- Every palette edit runs `refreshCycles`, because a cycle's phases hold colours, not references.
- **The backdrop is dark or light, and so is what is drawn over the art.** It goes by the theme
  until one is picked (`theme.svelte.ts`), so a light chrome may have a dark one: whatever shows
  against the art takes its colours from `backdrop.css` (`--ground`, `--line`, `--aid`, `--said`),
  never the theme's, and white over the art has a shade under it on light (`tint` in
  `Canvas.svelte`).

## Frames and playing

- **What plays is the whole subject**, as in Aseprite and Spine; the parts are detail under it. A
  part with nothing chosen plays along: its own animation of the name being played if it has one, on
  the one play head, otherwise the subject's frame as far as it has frames. The strip's thumbnails
  are the assembly at each frame for the same reason. With a part in hand whose strip is not the
  subject's length, the part plays alone and the subject stays on its first frame, as the part's
  frame numbers name none of the subject's. Lifting a part carries the parent's animations, so a
  subject cut into parts plays as it did.
- **The surface plays; there is no second canvas.** P puts the canvas in the play mode: the grid,
  ants, part boxes and onion go away, the tools are inert, and what is on screen is what a consumer
  draws. Escape or P puts back the frame you were drawing. One frame number, `shownFrame`, is what
  the canvas, the strip and the bar all read, and a second preview would have to be kept in step
  with it. The play head walks frames and a cycle's phases together, so a single frame whose colours
  cycle plays.
- **The parts are rows under the strip, a dope sheet.** Each row says what that part shows at each
  of the strip's frames, by the rule the canvas draws with, numbered only where it is not the
  column's own frame. Clicking a cell selects that part at that frame. Its menu says which frame the
  part shows there (`setCel`): a step of the animation the part plays, so an edit of the file, and a
  run of its own is begun from what it shows if it has none, as long as the sprite's first, or a
  part that goes round twice would change in two places. Where the part plays no animation there is
  no step to write, and the part is held, which is the editor's alone.
- **An animation is a lane under the frames it names.** The bar is a cell per frame rather than a
  span, because a run is an arbitrary list: a gap is a hole in the bar, and a hold is a cell with
  two numbers in it. Click a cell to add or drop that frame, drag to sweep a run (one undo entry).
  Files written as `clips` are still read.
- **A bar says which frames; a sequence says in what order.** Position cannot express "1 3 2" or a
  hold, so the selected run, and any that does not play in strip order, also shows its steps:
  draggable chips in playing order. A step is a position in the run, not a frame.
- **The strip is pictures; the numbers live where a sequence needs them**, on the lane cells and the
  step chips. The play head is a dot in the corner, as the accent border means selected. Pointing at
  a step lights the frame it plays.
- **Reordering is the platform's drag and drop, as `../nib`'s layer list does it** (`draggable`,
  `dropbefore`/`dropafter`, `landing.ts`): Safari starts a native drag on the press and stops
  sending pointermoves, so a pointer-driven one does nothing there. The marker is drawn outside the
  box, since opaque art swallows an inset one, and the app's file-drop handlers guard on
  `dataTransfer.types` including `Files`.
- **What is carried is an index, and it lands in its own kind**: a frame in the strip, a step within
  one run. `dragOver` calls `preventDefault` only over what the lifted thing can land on, so the
  cursor refuses the rest. `moveFrame` carries every animation's indices, and one drop is one undo
  entry.
- **The onion skin is tinted, not merely faint** (`ghost` in `render.ts`): a ghost in the art's own
  colours can be read as the art, and after Duplicate is indistinguishable from it. It keeps out of
  a turn, whose preview it would seem part of.
- **An export is what the canvas shows, indexed**: a PNG of the frame on screen, a GIF of the run
  the play head walks, each pose flattened as posed, with the variant on screen baked in. Nothing is
  quantised, as a sprite already is a palette and a grid. The encoders are core's, with no
  dependency. GIF's alpha is on or off, so the dialog says so when there is glass to lose.

## Modes

- **Turning is a mode, and it may invent colours.** Nobody knows the angle they want until they see
  it, so it previews on the real canvas. Every angle re-samples the pristine source, never the last
  preview, or the palette grows with every step. Quarter turns skip the sampler and are exact.
- **Three axes, and only one of them rotates.** `z` spins the art in the picture plane and the node
  grows for the corners. `y` and `x` are hinges: an orthographic view shows a turn out of the
  picture as foreshortening, so a hinge never grows the box, the dial stops at 90° and the sign does
  not matter. The hinge is a handle on the art, like the rotate pivot.
- **A turn is a session over frames.** A door swings over the frames it is drawn on, so the mode
  stays open while you walk the strip, and Apply puts the whole session down as one undo entry. What
  is remembered per frame is the dial, never the pixels. The strip marks an angled frame with a
  dashed accent border.
- **A turn can write a run of frames, and name it.** The frames stepper writes one frame per step
  from where the art is to the dial, each sampled from the pristine source against the palette the
  step before it grew. They land through `insertFrames` and get an animation. A selection cannot, as
  a float has no frames.
- **A whole node grows to hold a turn, and never shrinks.** Only the current frame rotates; the rest
  are padded, never cropped. A part keeps its centre while it grows. A selection stays in its frame
  instead.
- **A sprite with parts does not turn or flip whole; flatten is the door out** (`flattenSprite`,
  `core/CLAUDE.md`). The editor bakes the view, shown frames and hidden parts as posed, and opens it
  as a new unsaved document.
- **The perspective brush is a stamp, not a transform of the node**: the clipboard laid on a plane
  and put down where a click's line of sight meets it. Each click is its own undo entry, so there is
  no Apply, and Esc only puts the brush down. Its bar sits at the top of the pane, because what it
  draws, floors and roads, is at the bottom of the picture.

## Layout

- **The regions are the family's** (`homebrew:halo-interaction`): Navigate left, the surface centre,
  Subject right with the tool rail beside it, the timeline across the bottom, outcomes in the status
  bar with the region toggles at its right end. Somebody who has used `../nib` should not have to
  find anything twice. The Subject panel follows the subject, never the tool: Select is the most
  used tool and has no settings.
- **Navigate is one tree: the folder's files, the open one unfolded** with its levels and parts
  under its row, and a document not in the folder above the files. A departure from the family's
  tabs, because a sprite is one file and its parts are inside it. Only the open file unfolds: a
  closed one's rows would look drawable and not be.
- **The layers in the tree are the file's, whichever side is looked at** (`layers.svelte.ts`): their
  number and order never turn with the canvas, and picking one from a side across them turns the
  canvas to its own. One row, _Layers_, holds them, folded at first, as a car has dozens and `<` `>`
  go through them.
- **Folders in the sprite folder group the list.** A file's identity is its path (`cars/saab.json`,
  `core/src/folders.ts`), and its name is what it is called. A new, renamed, duplicated or detached
  sprite stays in the folder of what it came from. `use` stays a bare name (`usedFile`), so moving a
  file breaks no other. A move is a write and a delete, as a rename is.
- **A sprite's thumbnail is all of it, seen from its front** (`paintFront`), as the front grid of
  one in depth may be empty.
- **What is set for the canvas is in words, in a row above it** (`DepthBar.svelte`): the marks and
  the mirror for any sprite; for one in depth the slice looked at and the cross-section, then what
  the thing in hand has. A row rather than a bar over the canvas, because it is there all the time
  and would hide the cells under it.
- **Nothing that is picked moves the canvas.** The row above it is always one line of one height:
  what has no use now is greyed, and in a narrow window words give way to icons (`data-tight`). The
  frames below are as high as their edge was dragged to (`panels.dock`, `DockEdge.svelte`) and
  scroll within that.
- **The loupe is a size window, not a magnifier.** What a canvas at ×29 cannot tell you is how the
  art reads at the size a consumer draws it. It plays when the surface plays, and a zoom that would
  take more than two fifths of the pane is refused, with the reason said.

## Files and saving

- **Files are edited in place**, by one of two routes. A dev server with dab's Vite plugin,
  `dab edit` or `dab mcp` serves its sprite folder at `/__dab/api` (`cli/src/api.ts`): any browser,
  no picker, every write quoting the version it replaces. The served folder wins when present, and
  it is one project: a draft from anywhere else on that origin is not restored over it, and neither
  the first-visit help nor the example opens. Otherwise the File System Access API: Chrome and Edge
  write back to the opened folder, other browsers get a download. Its handle is kept in IndexedDB,
  but the permission is not, so a re-grant click is expected after a cold start.
- **In a served folder the open file saves itself** (`saveNow`, `autosave` in `App.svelte`), so what
  a model reads is what the person sees. Only there, because only there does a write quote a
  version. Autosave waits out a stroke, a turn and an open question, and stops at a conflict: what
  is in the way is the person's to choose, Save over it or Revert to it. "Overwrite?" is the one
  save that asks, because undo cannot bring the other version back.
- **A served folder says when its files change, and the open one follows.** The editor ignores its
  own writes on `/events` and takes anyone else's as one step that undo takes back, but only when
  nothing would be lost: unsaved edits, a mode or a float are kept, still based on the version they
  started from. **Replacing held work silently is the one thing this must never do.** With nothing
  open and nothing drawn, a file that appears opens itself. An open file gone from its place, with
  the same name and version in another folder, was moved, and is followed there.
- **The server and the tab come and go without each other.** The files and their versions are the
  truth, and everything else is said again when the feed opens: the editor lists the folder and
  follows what changed unheard (`refresh`, `follow`). The version an open file or a draft is based
  on is moved only by taking the newer copy. Every request names the folder it means (`?root=`),
  since the next server on the port may be another project's.
- **A reload must be undoable.** The draft in `localStorage` makes it safe to reload mid-drawing,
  but undo lives in memory, so the last state on disk is remembered beside the draft and Revert goes
  back to it. Remembered rather than re-read, because after a cold start the folder's permission is
  normally gone. Revert goes back to the file as it was opened, which a reload keeps, or autosave
  would make every change permanent.

## Traps

- A module and a component must not differ only by case — macOS resolves `./leveldialog.svelte` to
  `LevelDialog.svelte`. Name openers by verb (`newlevel.svelte.ts`).
- A bar over the canvas centred with `left: 50%` lays out in what is left of the pane — half of it —
  and wraps. Give it `width: max-content`, and stop `pointerdown` on it, or the pane's capture eats
  its clicks.
- An `$effect` that resets fields on open must run untracked, or the fields' own writes re-run it
  (`LevelDialog.svelte`).
- Sticky gutters need an opaque ground under every row; a tinted or missing cell lets scrolled
  content through (`Frames.svelte`, `.ground`).
- Browser tests set the viewport once, in the config. A `page.viewport()` resizes the real window,
  and a resize while another file's module is being fetched kills that fetch: "Failed to fetch
  dynamically imported module", from a file that passes on its own. Only the layout suite varies it.

## Checking

`yarn validate` is typecheck, lint and format; `just check` adds the tests. Browser tests
(`*.svelte.test.ts`) share one origin's storage — `setup.ts` clears the document keys before each,
or a draft from one file is restored over the next.

**Look at UI changes with `just shots <name>`.** Each scene in `shots/*.shot.ts` drives the app into
one state and photographs it into `shots/out/` (gitignored). Scenes are outside `check` because
their point is a picture someone reads: the design bugs here (a control collapsed to a 2px line, a
row overflowing, a marquee whose colour says the wrong thing) show in a picture and in no assertion.
The rig (`shots/rig.ts`) has the mount, a driver in cell coordinates and stock sprites. A scene
asserts the minimum that makes its picture mean something, as a component that failed to mount is a
blank rectangle. Two pictures of one scene can differ by themselves: a selection flashes, and its
dashes crawl.
