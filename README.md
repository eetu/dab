# dab

**▶ [Live demo](https://eetu.github.io/dab/)**

A pixel editor that saves sprites as text. Each row of pixels is a row of
characters, and a palette says which colour each character means:

```json
{
  "name": "car",
  "w": 8,
  "h": 3,
  "palette": { "R": "#e0344a", "K": "#0d0810" },
  "frames": [["..RRRR..", ".RRRRRR.", ".K.KK.K."]]
}
```

Because the art is text, a tweak to a roofline shows up in review as a changed line
you can point at. A game can also draw it without an image decoder.

## What you can do with it

- **Animate.** Draw frames with onion-skinning, name a run of them, and watch it
  play on the canvas.
- **Build from parts.** A car's doors and wheels have frames of their own, so
  opening a door doesn't mean redrawing the car. One wheel can serve every car in
  the folder.
- **Draw in depth.** Stack layers behind a sprite, turn it, and draw on any side or on
  a cut through the middle. A game can read the result as voxels.
- **Turn things.** Rotate the art, or swing it on a hinge like a car door, and dab
  writes the frames in between.
- **Recolour.** A variant changes palette colours without redrawing anything, and
  rust or lettering drawn on one variant stays out of the others. Cycling colours
  make water flow.
- **Draw at several sizes.** The near and far versions of a sprite stay in step
  frame by frame.
- **Export.** Save a frame as an indexed PNG or an animation as a GIF.

The live demo is the complete editor, and your files never leave your machine. Chrome
and Edge can open a folder and save in place, while other browsers download the file
instead. Press `?` in the editor for the guide.

## Use it in a project

The [`@anarkisti/dab`](cli/README.md) package puts the editor in a Vite dev server:

```sh
npm install -D @anarkisti/dab
```

```ts
// vite.config.ts
import dab from "@anarkisti/dab/vite";

export default defineConfig({ plugins: [dab({ sprites: "src/lib/sprites" })] });
```

`vite dev` then serves the editor at `/__dab/`, and it edits the files in that folder.
The package also has an MCP server, with which a model can draw in the same sprites while
you watch, and the functions a game needs to show them. [Its README](cli/README.md) covers
both.

[scene](https://github.com/eetu/scene) uses dab this way for the sprites in one of its
music visualisers.

## The format

[FORMAT.md](FORMAT.md) is the spec, and
[`schema/sprite.schema.json`](schema/sprite.schema.json) checks a file without running
dab. The format can still change between 0.x versions.

## Develop

The editor needs Node and [just](https://github.com/casey/just). The small server that
hosts it in a container also needs Rust and [bacon](https://github.com/Canop/bacon).

```sh
just ui         # the editor alone, which is enough for most work
just dev        # the server and the editor together
just check      # lint, format, typecheck and test, as CI does
```

[CLAUDE.md](CLAUDE.md) describes how the code is organised.
