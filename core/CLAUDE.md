# core — working here

The root `CLAUDE.md` has the format's conventions and why; FORMAT.md is the format for a consumer.
This is how the operations work, and what you need to change core without breaking either.

## Adding an operation

- Pure, string-in/string-out, generic over `<T extends SpriteBody>` so it works on a sprite, a part
  and a level alike, and written through `patch` — never a spread that drops `name`, a placement or
  `levels`.
- A frame operation remaps animations (`remapAnimations`) AND carries every level and every slice
  (`inStep` in `frames.ts`). Miss one and the file fails to load.
- An operation that drops or renames a palette character carries it through every variant
  (`mapVariants` in `palette.ts`), and the editor re-derives cycles after it (`refreshCycles`, from
  the cycles taken BEFORE the edit when a character goes).
- Whatever rewrites a grid goes through `mapGrids`, which takes the decals along. `decals.test.ts`
  holds each operation to giving the same result whether decals are baked in before it or after
  (`inVariant`).
- An operation that rewrites pixels by colour, or moves the canvas, carries every slice.
- A row or a column goes in or out of every frame, slice and decal at once (`addLine`,
  `removeLine`), and the parts past it move on.
- A transform that resamples is a back-map into `resample` (`sample.ts`), not a new loop: a turn, a
  hinge and the perspective brush differ only in where a result pixel comes from. Anything that
  invents colours goes through `paletteMapper`.

## Depth

- **One solid, three ways to cut a file.** `recutSlices` cuts the slices anew along another axis
  without moving a voxel; `stackSlices` only says which way the slices as drawn go. Where a cut's
  cells lie in the box is `cuts.ts` alone, which `voxelsOf` reads too. A slice's name goes with the
  slice it named. Parts go with the cut, which needs the sprites they borrow to be there
  (`uncuttable`, `resolve`); a sprite with levels is not cut, as they are of the grid as it is.
- The front is a slice like any other to `moveSlice` and `removeSlice` (`slicesOf`, `madeOf`), and
  its name is `front`. A new slice is a copy of the one in front of it, to draw over.
- `drawnFrom` (`sides.ts`) gives a sprite as seen from any of six sides, for the editor to draw on.
- A side in the mirror operations is the thing's own (`Side`, `Halves`, `mirror.ts`), whichever way
  its slices are cut.

## Colour

- **A blend that is not near an existing colour becomes one.** Indexed art cannot interpolate, so
  smoothing either invents entries or does not smooth. "Near" is OKLab distance: green carries most
  of the perceived brightness and blue almost none, so an RGB metric merges the wrong pairs and the
  palette fills with duplicates nobody can tell apart. When the characters run out, the nearest
  colour is reused rather than failing, and the editor shows the cost before it is paid.
- **Blending is in sRGB and premultiplied.** Hand-placed antialiasing is chosen in sRGB, so a
  generated blend has to sit where an artist would have put one. Premultiplied, an edge against
  nothing fades to transparent instead of toward a guessed backdrop, which would look right in the
  editor and wrong in the game.
- **The perspective brush's crisp setting is coverage**: 4×4 samples, the commonest colour among
  those that land on paint. Receding to the horizon a brush is thinner than a pixel within a few
  rows, and nearest-neighbour drops it where a hand-drawn road narrows to a line.
- **A level is derived, then drawn over** (`deriveLevel`): coverage down, Scale2x/3x up, no new
  colours.

## Flatten

Parts cannot turn together: a borrowed wheel is another sprite's pixels, each part would invent
blends in its own palette, and per-part sampling fades every edge against nothing, a halo at each
seam. `flattenSprite` bakes the assembly into one grid that can: the renderer's own walk, colours
composited source-over in sRGB before they become characters, then the reuse-or-allocate rule above.

## Rebase

**A rebase is three files and no memory** (`rebase.ts`): the art the hand began from, the hand's,
and the new art. Nothing in a sprite says it was generated, so a script needs no more than to write
its art to another file.

- Each node, cell, colour and place is settled by itself: what one side alone changed is that
  side's, what both changed is the hand's unless told, and every clash is reported.
- An edit goes where what surrounded it is found again, along the grid and across the slices, only
  as far as the grid grew.
- A recoloured cell is paint, and the new art says whether there is a cell to paint. In a sprite in
  depth paint goes in or out with the surface it was on (`surface.ts`), since a hull a voxel thicker
  would bury it; where there is none it is left out and told.
- Where the hand changed a size or a count and the art is new too, a rebase refuses: which cell was
  which is then a guess.

## Changing the format

A new key or rule touches four places together: `validate.ts`, the schema
(`schema/sprite.schema.json`), FORMAT.md, and the lists in `__tests__/schema.test.ts` — structural
rules in one, rules only the validator can say (one field against another) in the other. The test
fails until they agree. `json.ts` writes the key in a fixed place, one frame row per line;
`fromJson` still reads `clips` as `animations`.

## Layout

One module per concern, re-exported by `index.ts`. `patch.ts`, `mapper.ts`, `sample.ts` and
`surface.ts` are used by other modules and stay off the surface. A test file per module, with shared
sprites in `__tests__/fixtures.ts`; node only — the `DOM` lib in `tsconfig.json` is for types
(`CompressionStream`, `Blob`), not for a browser.

core is private and never published by itself. Its build checks the types and writes the
declarations that the package ships as `types/core/`.
