# @anarkisti/dab

**▶ [Live demo](https://eetu.github.io/dab/)**

[dab](https://github.com/eetu/dab) on a folder of character-grid sprites — rows
of characters plus the palette they mean ([the format](https://github.com/eetu/dab/blob/main/FORMAT.md)).
Three ways in:

- **A Vite plugin**: the pixel editor in your project's dev server, editing your
  sprite folder in place — any browser, no folder picker. A sprite written by
  anything else shows up in the open editor.
- **An MCP server**: a model reads frames as ruled rows, looks at renders, and
  draws through the same operations the editor uses. Every read returns a
  version and every write must quote it, so a save in the editor is never
  overwritten.
- **`@anarkisti/dab/core`**: the format itself, for a game to draw its sprites
  with — the walk the editor draws an assembly in (`layers`), a grid's frame as
  packed pixels (`pixels`), a whole subject in one (`assembly`), animations
  (`frameAt`), the validator. Pure, no DOM; a bundler takes only what is used.

The package installs no dependencies of its own: what the MCP server and the
plugin run is bundled in (licences in `dist/THIRD-PARTY-LICENSES.txt`).

0.x: the interface may change between minor versions.

## In a Vite project

```sh
npm install -D @anarkisti/dab
```

```ts
// vite.config.ts
import dab from "@anarkisti/dab/vite";

export default defineConfig({
  plugins: [dab({ sprites: "src/lib/sprites" })],
});
```

`vite dev` then serves the editor at `/__dab/`, and MCP on port 3061. That port
is the same in every project, so the MCP server is registered once:

```sh
claude mcp add --transport http dab http://localhost:3061/mcp
```

Sprites can be kept in folders of their own, such as `cars/saab.json`, and the
editor groups its list by them.

The MCP server serves whichever project's dev server is running, one at a time. Pass
`mcp: <port>` for another port, or `mcp: false` for none.

## Without a dev server

```sh
claude mcp add dab -- npx @anarkisti/dab mcp --root src/lib/sprites
```

`dab mcp` serves one folder over stdio. Ask the model to open the editor, and it
opens in your browser and shows each change as the model makes it.

To open the editor on a folder yourself:

```sh
npx @anarkisti/dab edit --root src/lib/sprites
```

The editor takes port 3062, or the next one that is free. Pass `--port`, or set
`DAB_PORT`, to start from another.

## In a game

```ts
import { assembly, frameAt } from "@anarkisti/dab/core";
import deer from "./sprites/deer.json";

// The deer at its walk's step, parts and all, facing left, as an ImageData.
const { w, h, x, y, px } = assembly(deer, frameAt(deer, "walk", step), { flip: "h" });
const rgba = new Uint8ClampedArray(px.buffer as ArrayBuffer);
ctx.putImageData(new ImageData(rgba, w, h), left - x, top - y);
```

`layers` gives the same subject grid by grid, for a game that caches each grid or
holds a part on a frame of its own. `pixels` turns one grid into packed pixels:

```ts
import { layers, pixels } from "@anarkisti/dab/core";

// The car at frame 0, with its door held open.
for (const l of layers(car, 0, {
  resolve, // returns the sprite that a part's `use` names, or null
  frameOf: (path, node, frame) => (path[0] === "door" ? 2 : frame),
})) {
  const g = pixels(l.body, l.frame, { variant: "night", flip: l.flip });
  // draw g at (left + l.x, top + l.y)
}
```

Cache what you draw, because these functions compute a fresh grid on every call.

## License

MIT
