# dab — repo overview

A pixel editor for character-grid sprites (rows of characters + a palette). The format and the tool
are general; the sprites belong to sibling apps (`../scene`, `../nahkarele`, `../drive`,
`../korpi`). `../nib` is the sibling editor whose canvas gestures and layout this one shares, and
`../raspi` deploys it.

## Layout

```text
core/        the format, its validator, and every pure operation on a sprite, one module
             per concern. Node-only tests. Imports name their `.ts` files, so its build is
             plain ESM. Published as `@anarkisti/dab/core`.
frontend/    the editor — Vite + Svelte 5 (runes) SPA, browser-mode vitest.
cli/         @anarkisti/dab, the published package (0.x): `dab mcp`, an MCP server over
             core for a model to read, render and draw with; `dab edit`; the Vite plugin
             serving the editor and a sprite folder in a dev server; and `/core`.
schema/      sprite.schema.json — the format for consumers, beside FORMAT.md (the prose).
             core's schema test holds it to validateSprite both ways; a rule the schema
             cannot say is listed in both places.
backend/     axum binary: serves frontend/dist with an SPA fallback, plus /status.
```

Each folder has a CLAUDE.md with its own conventions: how the editor behaves and why (`frontend/`),
rebasing, colour mapping and the other operations (`core/`), the served folder, the MCP tools and
publishing (`cli/`). A convention goes in the folder it is about, and here only when it is about the
format or the whole repo.

## The format

- **The format is the contract, and core reads it.** A cell's colour is
  `variant?.[ch] ?? palette[ch]`, with `.` transparent; an assembly is the walk in core's `standing`
  (behind-parts, own grid, the rest; a `use` or flipped part a leaf), which `layers` reads a slice
  of and `solidsOf` all of. The editor, `flattenSprite` and a game all draw through that walk, so a
  format change ships with the reader that draws it. A game takes `@anarkisti/dab/core` rather than
  writing a reader.
- **The format may break.** Every consumer is in-house, so a change is designed on its merits, and
  the readers and the files they hold are migrated with it. "An old reader still draws it" is not a
  constraint.
- **Nothing about a character is reserved.** Recolouring is named palette variants, which override
  the entries they name and inherit the rest; no character, dim factor or default colour means
  anything to dab. A key is one printable ASCII character, because a row is counted in characters,
  and outside ASCII one character is two code units or two tokens.
- **A colour may carry alpha**: `#rrggbb` or `#rrggbbaa`. Eight digits rather than an alpha map
  beside it keep `variant?.[ch] ?? palette[ch]` the whole rule, and a canvas takes the string as it
  is. Opaque is written the short way.
- **Palettes are local to a node.** Inheritance would add `?? parent.palette[ch]` to the one-line
  rule this repo is built on. The editor closes the gap instead.
- **What one variant alone has is its decals** (`decals.ts`): grids of the variant's own, in the
  palette's characters and colours that only the variant names, laid on the drawing by `rowsIn`.
  Without them every other variant has to paint a rust spot's character as the body round it. A
  decal over `.` is not drawn, so the shape is the same in every variant, and nothing that reads
  shape asks for one.
- **A colour cycle is generated variants, one per phase**: `name 1` … `name n`, each naming only the
  characters it turns, so the format has no key for it and a consumer no rule. A `cycles` key with a
  rate would put timing in the file, which is the consumer's. A cycle is read back off the variants
  (`cyclesOf`), never stored.
- **A part is a sprite.** `SpriteBody` is the shape a sprite and a part share, so `setPixels`,
  `resizeSprite`, `addFrame` and the rest apply to a part with no second implementation. A part adds
  only where it sits, and either its own pixels or a `use` naming another sprite: inline for what
  belongs to one subject, `use` for what is shared.
- **Which frame a part shows is runtime state, not authored state.** Shown frames, visibility and
  the previewed variant are never written; a door that has fallen off is the consumer not drawing
  that part. Timing and distances are the consumer's too.
- **A level is the subject at another size, in step with the sprite.** `levels: [{ name, …body }]`
  beside the sprite's own grid, which is the nearest size. A key rather than files named `deer@far`,
  because only one document with one undo stack can keep them in step: a level has the sprite's
  frame count, plays its animations and has no parts. Addressed like a node, `["@far"]`, so every
  tool works on it unchanged, which is why a part's name may not start with `@`.
- **A slice is the subject a voxel further back, in step with the sprite.** `slices: [{ frames }]`
  behind the sprite's own grid, which is the front, so a flat reader draws the face and a game
  reading a model stacks the rest (`voxelsOf`). Depth is an axis of its own: a frame is a moment
  everywhere, and a model can move. A slice is only frames, their decals and perhaps a name; size,
  palette, variants and animations are the sprite's. Addressed `["#1"]` right behind the front, so a
  part's name may not start with `#`. The path is the slice's place, because its identity is how
  deep it is; `name`, and `front` for the sprite's own grid, are labels.
- **A part in depth begins on a slice of its parent** (`z`, any integer), and its own slices go on
  from there. One with pixels of its own is sliced the way its parent is; a borrowed one is cut to
  go that way as it is read (`spanOf`, `gridIn`), so a seat drawn from above stands in a car drawn
  from its side. A slice has no parts: what is put on one is the sprite's, at that `z`.
- **Sprite JSON is written one frame row per line**, at every depth, and a `use` part on one line,
  so a changed pixel or a moved wheel reads as one changed line. Prettier is kept away from sprites
  in every repo that holds them.
- **Words.** On screen a slice is a layer, or a section from another side than the file's, and a
  level is a size. The code, the format and the MCP tools say slice and level.

## One implementation

- **An edit both can make is one function in core.** The editor and the MCP tools call the same
  `mirrorSide`, `mirrorCells` and `flipBody`, so a person and a model get the same result and a fix
  reaches both. Path awareness (`withNode`) lives in core for the same reason, which keeps the MCP
  server a thin wrapper.
- **The tools are local.** The editor reaches the disk through the browser or a dev server on the
  same machine, and a model through a local `dab`. The deployed server holds no sprites
  (`cli/CLAUDE.md` has why).

## Working on this repo

- `./install-hooks.sh` once after cloning: a pre-commit hook that lints and formats what is staged.
- `just check` — the whole gate: format, lint, typecheck and test across the yarn workspace (core,
  frontend, cli) and the Rust workspace. CI (`ci.yaml`) runs the same per side, for the sides a pull
  request touches, and branch protection requires its `ci-gate` job alone. Safe to run with
  `just dev` up: vitest keeps its optimized dependencies in `node_modules/.vitest-cache`, because
  sharing the dev server's `.vite` makes each side rebuild the other's cache and the dev server
  answer `504 Outdated Optimize Dep`.
- `just dev` — backend (bacon, headless) + frontend (vite) together, one Ctrl-C. `just ui` is the
  frontend alone, which is enough for editor work. The backend takes `127.0.0.1:3060` (`DAB_BIND`)
  and serves the build in `DAB_STATIC_DIR`; `backend/.env` is read if present.
- `just ui-on <folder>` — the editor on that folder through the built Vite plugin, as a consumer's
  dev server will serve it.
- `just shots [filter]` — photographs the editor in each scene of `frontend/shots/`. Look at the
  pictures after any UI change (`frontend/CLAUDE.md`).
- `just cli` builds `cli/dist/dab.js`, the plugin `cli/dist/vite.js` and the editor it serves.
- The image: `podman build --target dab -t dab .` — scratch, the static binary and `dist/`, a few
  MB; it listens on `0.0.0.0:3060`.
- `just release X.Y.Z` releases the package (`cli/CLAUDE.md`).

## Out of scope

- Layers that composite into the grid being edited. The format is one grid per frame, and the tools
  are built on that. What the editor calls a layer is a slice, which is depth.
- Free scale, sub-pixel offsets, tweening, bones. Turning is in because it is an operation on pixels
  and leaves no trace in the file, where rotation as a part property would drag coordinate
  arithmetic behind it. A hinge turn scales one axis, but as a turn, with an angle and a hinge
  rather than a width.
- Resampling as a resize. Resize crops or pads: "make it bigger" means a bigger canvas, not a
  blurrier drawing.
- RotSprite. It keeps pixel art crisp when you cannot add colours; here you can, and supersampling
  covers the same ground in a few hundred lines less. An 8× upscale is also the point at which wasm
  would earn its keep: the present sampler takes ~3 ms on a node this format can hold.
- Per-frame durations. If they ever land, they land as Aseprite does it: a per-frame array,
  orthogonal to animations.
- Chained `use` references (a borrowed part is a leaf) and `flip` on a subtree. Both can be added
  later; neither is worth the coordinate arithmetic now.
- A file store on the deployed server.
