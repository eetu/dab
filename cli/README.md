# @anarkisti/dab

**▶ [Live demo](https://eetu.github.io/dab/)**

[dab](https://github.com/eetu/dab) is a pixel editor that saves sprites as text: rows of
characters, and a palette that says which colour each character means. This package works on
a folder of such sprites in your project, in three ways:

- **The Vite plugin** puts the editor in the project's dev server. The editor saves straight
  to the folder in any browser, and shows changes that anything else makes to the files.
- **The MCP server** lets a model read, draw and render the same sprites. A write is refused
  if the file has changed since the model read it, so the model can't overwrite what you
  have drawn in the meantime.
- **`@anarkisti/dab/core`** has the functions a game needs to read and draw sprites. They
  need no DOM, and a bundler takes only the ones you use.

Installing the package adds no dependencies. While the version is 0.x, the interface can
change between minor versions, and the
[changelog](https://github.com/eetu/dab/blob/main/CHANGELOG.md) says how.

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

`vite dev` then serves the editor at `/__dab/`, and MCP on port 3061. The port is the same
in every project, so you register the MCP server once:

```sh
claude mcp add --transport http dab http://localhost:3061/mcp
```

MCP works on the project whose dev server started first. Pass `mcp: <port>` to the plugin for
another port, or `mcp: false` for no MCP.

If the project has a formatter, exclude the sprite folder from it. dab writes one row of
pixels per line, and a formatter would pack the rows together.

## Without a dev server

To let a model draw in a folder, register `dab mcp` on it:

```sh
claude mcp add dab -- npx @anarkisti/dab mcp --root src/lib/sprites
```

Ask the model to open the editor, and you can follow each change in your browser. To open
the editor on a folder yourself, run:

```sh
npx @anarkisti/dab edit --root src/lib/sprites
```

The editor takes port 3062, or the next one that is free. Pass `--port`, or set `DAB_PORT`,
to start from another.

## In a game

`assembly` gives a whole subject as packed pixels, and `frameAt` the frame that an animation
shows at a step:

```ts
import { assembly, frameAt } from "@anarkisti/dab/core";
import deer from "./sprites/deer.json";

// The deer at its walk's step, parts and all, facing left, as an ImageData.
const { w, h, x, y, px } = assembly(deer, frameAt(deer, "walk", step), { flip: "h" });
const rgba = new Uint8ClampedArray(px.buffer as ArrayBuffer);
ctx.putImageData(new ImageData(rgba, w, h), left - x, top - y);
```

`layers` gives the same subject grid by grid, for a game that caches each grid or holds a
part on a frame of its own. `pixels` turns one grid into packed pixels:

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

`voxelsOf` gives a sprite that has layers as voxels, its parts included, and `solidsOf` gives
each part on its own.

Cache what you draw, because these functions compute a fresh result on every call.
[The format](https://github.com/eetu/dab/blob/main/FORMAT.md) explains what is in a file.

## License

MIT
