# The dab sprite format

One sprite is one JSON file: rows of characters, and the palette they mean. The
format is the contract, and `@anarkisti/dab/core` reads it the way the editor
draws it ([its README](cli/README.md) shows how); a consumer that would rather not depend on it can
write a reader from the rules here (the sketch at the end draws one grid), and can
check a file without running dab's code against
[`schema/sprite.schema.json`](schema/sprite.schema.json). The rules below are
the ones `validateSprite` enforces; the schema says every one of them that JSON
Schema can, and the last section lists the ones it cannot.

The format may change. Every consumer is in-house, and is moved with it.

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
| `decals`     |          | variant → frames that it alone has — see Decals        |
| `materials`  |          | character → what it is made of — see Materials         |
| `animations` |          | name → frame indices, in playing order                 |
| `parts`      |          | child grids placed on this one — see Parts             |
| `levels`     |          | the same subject drawn at other sizes — see Levels     |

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

A variant names alternate colours for some of the palette's characters and
inherits the rest. A character that the palette does not have is a colour of the
variant's own, for its decals. A consumer picks a variant by name.

**Colour cycles** are variants too: a run of palette entries rotated, written
as one variant per phase — `water 1`, `water 2` … `water n` — each naming only
the characters it turns. Phase 1 is the palette as drawn. A consumer cycles by
drawing `water k` on its own clock, counting phases up to the first missing
number.

## Decals

```json
"variants": { "rusted": { "A": "#8a8a8a", "r": "#aa5500" } },
"frames": [["AAAA", "A..A"], ["AAAA", "AAAA"]],
"decals": { "rusted": [["r...", "...."], []] }
```

What one variant alone has on it, such as rust, lettering or a stripe: cells laid
on the drawing when it is shown in that variant. The drawing and every other
variant know nothing of them. `decals` names a variant of the same node and has a
grid for each of its frames, of the frame's size, or `[]` where the frame has none.

A decal's `.` shows the drawing under it, and a decal over a `.` of the drawing is
not drawn. Decals therefore recolour what is there and never change its shape, so
whatever a reader works out from the shape holds in every variant. A part, a level
and a slice each have their own.

## Materials

What some of the palette's characters are made of, by name: `{ "A": "rubber",
"S": "stainless-steel" }`. A name is a lowercase word, hyphens between words.
It may only name characters the palette has; one it does not name is made of
nothing in particular. The format gives only the names: what `rubber` does
(burns smoky, floats) is the reader's. A slice is made of what the sprite is;
a part and a level say their own. `voxelsOf` gives each voxel its material
(`materialAt`).

## Animations

A list of frame indices, each less than the number of frames, never empty. A
repeated index is a hold; reversing is reading the list backwards. There are no
durations: a consumer's clock is its own.

## Parts

A part is a child grid at an offset in its parent's pixels, drawn after the
parent's own grid (or before it, with `behind`), in list order.

| key      | what it is                                                             |
| -------- | ---------------------------------------------------------------------- |
| `name`   | unique among its siblings; may not start with `@` or `#`               |
| `x`, `y` | whole pixels, in the parent's coordinates; may be negative             |
| `z`      | the parent's slice that the part begins on, 0 (the front) unless given |
| `behind` | `true` draws it before the parent's grid                               |
| `flip`   | mirrors it: `"h"`, `"v"`, `"d"` or any of them together, in that order |
| `use`    | the name of another sprite to draw here — a leaf, never its own sprite |

A part has **either** its own body (`w`, `h`, `palette`, `frames`, and
optionally `variants`, `animations`, `slices` and `parts` — a part is a sprite)
**or** a `use`, never both. Give a part its own body when it belongs to this subject alone,
such as a trunk lid, and `use` when several sprites share it, such as a wheel.
Where sprites are kept in folders, `use` draws the one in the same folder, or
else one by that name in any other.
Parts nest at most four deep. Which frame a part shows, and
whether it is drawn, is the consumer's state, not the file's.

To draw a node: its `behind` parts, then its own grid, then the rest — each at
its parent's offset plus its own, each showing whichever frame the consumer
says.

### In depth

```json
"parts": [{ "name": "seat_l", "x": 41, "y": 9, "z": 6, "use": "seat" }]
```

A part with slices of its own stands in its parent's: its front on slice `z`, and
the rest a slice further on each. `z` is a whole number and may be negative, as
may `x` and `y`: a mirror sticks out of a door. Flat, a part is a voxel thick.

- A part's own slices go the way the sprite's do, so a part has no `stack`.
- A `use` part is the same thing in any sprite, whichever way either file is
  sliced: a seat sliced from the front stands the right way up in a car sliced
  from the side. `x`, `y`, `z` and `flip` are in the parent's terms.
- `"d"` in `flip` mirrors along the slices, the first for the last. A flipped
  part carries no parts.

## Levels

```json
"levels": [
  { "name": "far", "w": 13, "h": 12, "palette": { "A": "#8a5a2a" }, "frames": [["…"]] }
]
```

The sprite drawn at another size, beside its own grid (which is the nearest).
Only the sprite itself has levels. A level has a non-empty name without `/`,
unique among the levels; its own palette and variants; and **exactly as many
frames as the sprite**, because it plays the sprite's animations — it has no
`animations` of its own, and no parts. Which size to draw at which distance is
the consumer's.

## Slices

```json
"slices": [
  { "name": "tread", "frames": [["…"]] },
  { "frames": [["…"]] }
]
```

The sprite in depth: what lies behind its own grid, a voxel further back each,
front to back, every one as seen from in front. The sprite's own grid is the
front, so a reader that draws it flat draws the face it shows; a reader that
takes it as a thing in three dimensions stacks the slices behind it, one pixel
to a voxel. A tyre standing up is a grid and three slices: a sidewall, the tread
twice, a sidewall. The sprite and its parts have slices, a level has none. A slice is frames and
perhaps `decals` and a `name` — its size, palette, variants and animations are the sprite's,
so one palette colours the whole thing — and it has **exactly as many frames as
the sprite**: a frame is still a moment, and a model that moves moves every
slice together. What is said here of a sprite goes for a part with slices. A path names one by its place, `["#1"]` the slice right behind
the front, whatever it is called, so a part's name cannot start with `#`. The
name is a label for whoever draws it, and `"front"`, beside `slices`, is the same for the sprite's
own grid. The editor calls slices _layers_, its own grid the first of them, layer 0.

`"stack"` says which way the slices go from the sprite's grid, a voxel each:

| `stack`                 | the grid is                   | across        | down          |
| ----------------------- | ----------------------------- | ------------- | ------------- |
| `"back"` (unless given) | the front                     | left to right | top to bottom |
| `"down"`                | the top, seen from above      | left to right | back to front |
| `"left"`                | the side, seen from the right | front to back | top to bottom |

`voxelsOf` gives a reader the same thing the right way up whichever it is, and
`recutSlices` turns one into another with the voxels kept, though every row of the file
changes. The editor draws on any side and leaves `"stack"` as it is.

## How dab writes a file

Keys in a fixed order, and one frame row per line, so a changed pixel is a
changed line in the diff. A `use` part is written on one line. Keep formatters
away from these files: packing the rows onto one line turns the art into a wall
of quoted strings.

## Rules only the validator checks

JSON Schema cannot relate one field to another, so these are `validateSprite`'s
alone — a file can satisfy the schema and still break one:

- each frame has `h` rows of exactly `w` characters;
- every character in a frame is `.` or in the palette;
- a material is of a character that the palette or a variant has;
- decals are of a variant the node has, with as many frames as the node, each `[]`
  or of the frame's size, in the palette's characters and that variant's own;
- an animation's indices are less than the number of frames;
- part names are unique among siblings, and level names among levels;
- a part does not `use` the sprite it belongs to;
- parts nest at most four deep;
- every level has as many frames as the sprite;
- every slice has as many frames as the sprite, each `h` rows of `w` characters
  in the sprite's colours.

`core/__tests__/schema.test.ts` holds the two to each other: whatever the
validator accepts, the schema accepts; whatever it rejects, the schema rejects
too, except for the rules above.

## A reader

Enough to draw one frame of a grid, in a colourway, on a canvas:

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

A level is the same call on `sprite.levels.find((l) => l.name === "far")`; parts
add the loop under Parts, which is `layers` in `@anarkisti/dab/core`, the walk
the editor draws with.
