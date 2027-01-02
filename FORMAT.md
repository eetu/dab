# The dab sprite format

One sprite is one JSON file that holds rows of characters and the palette they mean.
`@anarkisti/dab/core` reads the format the way the editor draws it, and
[its README](cli/README.md) shows how. To read a sprite without that package, write a
reader from the rules here; the sketch [at the end](#a-reader) draws one grid.

`validateSprite` enforces every rule on this page, and
[`schema/sprite.schema.json`](schema/sprite.schema.json) checks a file without running
dab's code. [The last rules](#rules-only-the-validator-checks) are those that JSON Schema
cannot express. The format can still change between 0.x versions.

## A sprite

```json
{
  "name": "sign",
  "w": 4,
  "h": 2,
  "palette": { "A": "#ff2080", "B": "#20e0ff80" },
  "variants": { "cyan": { "A": "#20e0ff" } },
  "animations": { "flicker": [0, 1, 1] },
  "frames": [
    ["AAAA", "B..B"],
    ["AAAA", "...."]
  ]
}
```

| key          | required | what it is                                             |
| ------------ | -------- | ------------------------------------------------------ |
| `name`       | yes      | non-empty; the file is `name.json`, and `use` names it |
| `w`, `h`     | yes      | whole numbers, at least 1                              |
| `palette`    | yes      | character → colour                                     |
| `frames`     | yes      | at least one; each is `h` strings of `w` characters    |
| `variants`   |          | name → { character → colour }: alternate colourways    |
| `decals`     |          | variant → frames that only it has, see Decals          |
| `materials`  |          | character → what it is made of, see Materials          |
| `animations` |          | name → frame indices, in playing order                 |
| `parts`      |          | child grids placed on this one, see Parts              |
| `levels`     |          | the same subject drawn at other sizes, see Levels      |
| `slices`     |          | the grids behind this one, for depth, see Slices       |
| `stack`      |          | which way the slices go, see Slices                    |
| `front`      |          | a name for the sprite's own grid beside its slices     |

Unknown keys are ignored. A key once called `clips` is read as `animations`.

## Colours

- `.` is transparent, everywhere, and is never a palette key.
- A palette key is one printable ASCII character (`!` to `~`), any but `.`.
- A colour is `#rrggbb`, or `#rrggbbaa` for one you can see through. A colour that
  ends in `00` is invisible but still drawn, while `.` means nothing is there.
- Every character in a frame is `.` or a key of that node's palette. In a variant's
  decals it may be one of that variant's own colours too.

A cell's colour is the whole rule:

```ts
ch === "." ? null : (variant?.[ch] ?? palette[ch]);
```

## Variants

A variant names alternate colours for some of the palette's characters and inherits the
rest. A character that the palette does not have is a colour of the variant's own, for its
decals. Whoever draws the sprite picks a variant by name.

**Colour cycles** are variants too. A run of palette entries is rotated and written as one
variant per phase, `water 1`, `water 2` … `water n`, each naming only the characters that
turn. Phase 1 is the palette as drawn. To play a cycle, draw `water k` on a clock of your
own and count the phases up to the first missing number.

## Decals

```json
"variants": { "rusted": { "A": "#8a8a8a", "r": "#aa5500" } },
"frames": [["AAAA", "A..A"], ["AAAA", "AAAA"]],
"decals": { "rusted": [["r...", "...."], []] }
```

Decals are cells that only one variant has, such as rust, lettering or a stripe. They lie
on the drawing when it is shown in that variant, and neither the drawing nor another
variant changes. `decals` names a variant of the same node and has a grid of the frame's
size for each of the node's frames, or `[]` for a frame without any.

The drawing shows through a decal's `.`, and a decal over a `.` of the drawing is not
drawn. Decals therefore recolour what is there and never change its shape, so anything a
reader works out from the shape holds in every variant. A part, a level and a slice each
have their own.

## Materials

`materials` says what a character is made of, by name: `{ "A": "rubber", "S":
"stainless-steel" }`. A name is a lowercase word, with hyphens between words, and the
character is one that the palette or a variant has. A character without a material is made
of nothing in particular.

The format gives only the names, and what `rubber` does, such as burn or float, is up to
the reader. A slice shares the sprite's materials, while a part and a level have their own.
`voxelsOf` gives each voxel its material, and `materialAt` reads it.

## Animations

An animation is a list of frame indices, each less than the number of frames, and never
empty. Repeat an index to hold a frame. There are no durations, because every game has a
clock of its own.

## Parts

A part is a child grid at an offset in its parent's pixels.

| key      | what it is                                                                              |
| -------- | --------------------------------------------------------------------------------------- |
| `name`   | unique among its siblings; may not start with `@` or `#`                                |
| `x`, `y` | whole pixels, in the parent's coordinates; may be negative                              |
| `z`      | the parent's slice that the part begins on, 0 (the front) unless given                  |
| `behind` | `true` draws the part before the parent's grid                                          |
| `flip`   | `"h"` left for right, `"v"` upside down, `"d"` front for back, or several in that order |
| `use`    | the name of another sprite to draw here; never the sprite the part is in                |

A part has **either** a body of its own **or** a `use`, never both. A body is what a sprite
has: `w`, `h`, `palette` and `frames`, and optionally `variants`, `decals`, `materials`,
`animations`, `slices`, `front` and `parts`. Give a part its own body when it belongs to
this subject alone, such as a boot lid, and `use` when several sprites share it, such as a
wheel. Where sprites are kept in folders, `use` draws the one in the same folder, or else
one by that name in any other.

To draw a node, draw its `behind` parts, then its own grid, then the other parts, each
group in list order. Each part goes at its parent's offset plus its own. Which frame a part
shows, and whether it is drawn at all, is up to whoever draws the sprite, and the file does
not say.

Parts nest at most four deep. A flipped part has no parts, and the parts of a sprite drawn
through `use` are not drawn.

## Levels

```json
"levels": [
  { "name": "far", "w": 13, "h": 12, "palette": { "A": "#8a5a2a" }, "frames": [["…"]] }
]
```

A level is the sprite drawn at another size. The sprite's own grid is the nearest one, and
which size to draw at which distance is up to the game. The editor calls a level a _size_.

Only the sprite itself has levels. A level has a non-empty name without `/`, unique among
the levels, and its own palette and variants. It plays the sprite's animations, so it has
**exactly as many frames as the sprite** and no `animations`. It has no parts or slices.

## Slices

```json
"slices": [
  { "name": "tread", "frames": [["…"]] },
  { "frames": [["…"]] }
]
```

Slices give a sprite depth. Each is a grid one voxel further back than the one before it,
and all of them are drawn as seen from the front. The sprite's own grid is the front, so a
flat reader draws the face, and a reader of models stacks the slices behind it, one pixel
to a voxel. A tyre standing up is a grid and three slices: a sidewall, the tread twice and
the other sidewall. The editor calls slices _layers_, and the sprite's own grid is layer 0.

A slice has `frames`, and perhaps `decals` and a `name`. Its size, palette, variants and
animations are the sprite's. A frame is a moment in every slice at once, so a slice has
**exactly as many frames as the sprite**.

A path names a slice by its place, and `["#1"]` is the one right behind the front. The
`name` is only a label, and `front`, beside `slices`, is the same label for the sprite's own
grid.

`stack` says which way the slices go from the sprite's grid:

| `stack`                 | the grid is                   | across        | down          |
| ----------------------- | ----------------------------- | ------------- | ------------- |
| `"back"` (unless given) | the front                     | left to right | top to bottom |
| `"down"`                | the top, seen from above      | left to right | back to front |
| `"left"`                | the side, seen from the right | front to back | top to bottom |

`voxelsOf` gives a reader the voxels the right way up for every `stack`. `recutSlices`
turns one `stack` into another and keeps the voxels, though every row of the file changes.

### Parts in depth

```json
"parts": [{ "name": "seat_l", "x": 41, "y": 9, "z": 6, "use": "seat" }]
```

A part with slices stands in its parent's, with its front on slice `z` and its own slices
behind that. Without slices it is one voxel thick. `z` may be negative, as `x` and `y` may,
so a mirror can stick out of a door.

- A part's own slices go the way the sprite's do, so a part has no `stack`.
- A `use` part stands the same way up in every sprite, whichever way either file is sliced.
  A seat sliced from the front fits a car sliced from the side. `x`, `y`, `z` and `flip` are
  in the parent's terms.
- `"d"` in `flip` mirrors the part along the slices, the first for the last.

## How dab writes a file

dab writes the keys in a fixed order and one frame row per line, so a changed pixel is a
changed line in the diff. A `use` part takes one line. Keep formatters away from these
files, because packing the rows onto one line hides the drawing.

## Rules only the validator checks

JSON Schema cannot relate one field to another, so a file can satisfy the schema and still
break one of these:

- each frame has `h` rows of exactly `w` characters;
- every character in a frame is `.` or in the node's palette;
- a material is of a character that the palette or a variant has;
- decals are of a variant the node has, with as many frames as the node, each `[]`
  or of the frame's size, in the palette's characters and that variant's own;
- an animation's indices are less than the number of frames;
- part names are unique among siblings, and level names among levels;
- a part does not `use` the sprite it belongs to;
- parts nest at most four deep;
- every level has as many frames as the sprite;
- every slice has as many frames as the sprite or the part it is of, each `h` rows of `w`
  characters in that one's colours.

The schema accepts every file that the validator accepts, and rejects every file that
breaks any other rule.

## A reader

This function draws one frame of a grid on a canvas, in a variant:

```ts
type Body = {
  w: number;
  h: number;
  palette: Record<string, string>;
  variants?: Record<string, Record<string, string>>;
  decals?: Record<string, string[][]>;
  frames: string[][];
};

function draw(
  ctx: CanvasRenderingContext2D,
  s: Body,
  frame: number,
  x: number,
  y: number,
  variant = "",
) {
  const decals = s.decals?.[variant]?.[frame];
  s.frames[frame].forEach((row, dy) => {
    [...row].forEach((under, dx) => {
      const over = decals?.[dy]?.[dx] ?? ".";
      const ch = under === "." || over === "." ? under : over;
      const colour = ch === "." ? null : (s.variants?.[variant]?.[ch] ?? s.palette[ch]);
      if (colour) {
        ctx.fillStyle = colour;
        ctx.fillRect(x + dx, y + dy, 1, 1);
      }
    });
  });
}
```

For a level, call it with `sprite.levels.find((l) => l.name === "far")`. For parts, add the
loop described under [Parts](#parts), which `layers` in `@anarkisti/dab/core` does.
