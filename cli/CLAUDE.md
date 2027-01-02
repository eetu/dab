# cli — working here

The published package, `@anarkisti/dab`: `dab mcp`, an MCP server over stdio
on one folder of sprites; `dab edit`, the editor on one; `@anarkisti/dab/vite`, a Vite plugin serving the
editor and the folder in a dev server; and `@anarkisti/dab/core`, core itself,
for a game to draw sprites with. The root `CLAUDE.md` has why it is a local
process and not a service on the Pi.

## Layout

```text
src/core.ts     `/core`: core re-exported, bundled to dist/core.js; its declarations
                are core's own build, copied to types/core/ by
                scripts/core-types.mjs (not committed)
src/dab.ts      the command: `dab mcp` and `dab edit`, with --root (else $DAB_ROOT,
                else cwd) and --port for the editor (else $DAB_PORT, else 3062)
src/editorport.ts  the editor and the files API on a port of their own, for a
                folder without a dev server: the first free one from 3062 up,
                given as 127.0.0.1 because `localhost` may be another
                program's ::1. `dab mcp` starts it on the first `open_editor`
                and ends with its client
src/listen.ts   listen on loopback, and let go of a port
src/vite.ts     the plugin, dev server only: the built editor at /__dab/ (from
                dist/editor, beside it), the files API at /__dab/api, and MCP
                on its own port
src/mcpport.ts  MCP on port 3061 for whichever project is running — registered
                once, one project at a time; a second dev server leaves the
                port to the first and names it (from /status)
src/editor.ts   serves a built SPA from a folder, index.html for any route
src/api.ts      the files API — list, read, versioned write and delete, and
                /events, the folder's changes as server-sent events (one
                watcher, alive while anyone listens), its own folders'
                included. It answers loopback
                requests addressed to localhost only, so `vite --host` does
                not put a write API on the LAN
src/server.ts   the MCP server, its instructions to the model, the tool modules
src/mcphttp.ts  the same server over Streamable HTTP, stateless: one per
                request, over the store the editor's API shares
src/store.ts    the folder: root confinement, versions, validated atomic writes,
                and what a sprite's `use` parts resolve to. A refusal carries
                its kind (stale, invalid, outside, missing) for HTTP's status
src/text.ts     node paths, located refusals, the ruled grid
src/render.ts   flatten → composite → PNG, scaled to about 512 px
src/tools/      read (outline, rows), look (render, lineup, posed or not), draw
                (cells, shapes, rows, outline, shade), edit (frames, palette,
                animations, levels, transforms, parts), history (diff, carry,
                mirror, rebase — measured from a version the store has seen,
                or one git has), batch, editor (open_editor, there
                when the editor is built); common.ts has the plans
```

## Adding a tool

- **Over core, never beside it.** If a tool needs logic core lacks, it goes
  into core first, with its test there, and the tool wraps it. Setting a key
  (a variant's colour, an animation's run) is data rather than logic, and may
  be done here.
- **A write tool is a plan, registered with `registerWrite`**: the node, a
  pure function on it, how to report it. `editNode` runs one — load, check the
  quoted version, apply through `withNode`, save through `validateSprite` and
  `toJson` — and `batch` runs many against one load and one save, so a tool is
  batchable the moment it exists. One write is one undo entry in the editor.
  What a level follows rather than owns (frames, animations) passes `shared`.
- **"Since" is a version the store has seen**, or one git has (`committed`,
  `git:<commit>`). The store keeps every version it reads or writes, the last
  64 per file; `diff`, `carry`, `mirror` and `rebase` measure from one, and say
  so when asked about one they never saw.
- **A refusal is `fail`, and says where and what to do**: the node, the
  range, the keys there are. A model acts on the sentence it is given, so
  "frame 7 is out of range" without the range just gets a second guess.
- Coordinates are zero-based in the named node's own pixels. Rows are the
  working representation; a render is for looking.

## Build and test

- `build` builds core (its declarations become `types/core/`), then bundles
  `src/dab.ts`, `src/vite.ts` and `src/core.ts` with everything they import
  but Node's own modules: core's source, and the SDK and zod as far as dab
  reaches into them. So the package has no `dependencies` and a consumer
  installs one package; the SDK and zod are dev dependencies, and a fix in
  either reaches users by a dab release. The bundle's licences go to
  `dist/THIRD-PARTY-LICENSES.txt`. Vite is only ever a type. Then it builds
  the editor into `dist/editor` with `/__dab/` as its base — after, since the
  bundle step empties `dist/`.
- Tests drive a real `Client` over `InMemoryTransport` against a temp folder
  (`__tests__/client.ts`).
  Before calling a tool done, use it on real sprites (copy them out first):
  nib's MCP found every one of its real bugs by drawing through it, and none
  by compiling or unit tests.

## Publishing

- What ships is `dist/` (the three entries, the built editor, the bundled
  licences), `types/vite.d.ts` — written by hand; `__tests__/types.check.ts`
  fails the typecheck if it drifts — `types/core/`, core's own declarations,
  the README and the LICENSE. `dab-core` is a dev dependency: private, and
  bundled in, so it never reaches npm.
- `scripts/publish-smoke.mjs` packs the package as npm would, installs it
  into a throwaway project and uses what shipped: the plugin, the editor,
  the types, the licences, `dab mcp` over stdio, and `/core` in bare node and
  to tsc with node's resolution. It fails if the package declares a
  dependency. Run it after changing what ships.
- A change someone using the package would notice adds its line to
  `CHANGELOG.md`'s `[Unreleased]`.
- A release is `just release X.Y.Z` from an up-to-date main. It opens a pull
  request from `release/X.Y.Z` with the version and the changelog's date, and
  once that is green CI's Ship job merges it, tags `vX.Y.Z` and starts
  `release.yaml`: the whole gate and the smoke test, then the publish with
  provenance through npm trusted publishing (OIDC, no token), then the GitHub
  release with the changelog's section. `just release X.Y.Z --draft` waits
  until it is marked ready. 0.x on purpose: the interface may still change
  between minor versions.
