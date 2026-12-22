# Changelog

Notable changes to `@anarkisti/dab`. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and dab uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.2.6] - 2026-12-22

### Added

- **`open_editor`**, an MCP tool: a model opens the editor on the folder it draws in, in your
  browser, and you watch its changes arrive.
- `dab edit --root DIR` opens the same editor without a model.
- `--port` or `DAB_PORT` sets the editor's port. Without them it is the first free one from 3062.

### Changed

- With nothing open and nothing drawn, the editor opens a new file in the folder by itself.

## [0.2.5] - 2026-10-13

### Fixed

- Playing a part's animation also moved every other part; now only that part plays.

## [0.2.4] - 2026-10-11

### Changed

- "Add part…" is in the sprite row's ⋯ menu only.

## [0.2.3] - 2026-10-11

### Added

- **Materials:** `"materials": { "A": "rubber" }` names what a palette colour is made of. Set it in
  the editor's "made of" field or with the `palette` tool's `material` op; `voxelsOf` returns it.
- The sprites panel's + makes a new sprite. It stays listed as a draft until saved or discarded, and
  survives a reload.

## [0.2.2] - 2026-10-11

### Added

- `"stack": "down"` turns a sprite's slices into floors below its grid, for things drawn from above.

## [0.2.1] - 2026-10-11

### Added

- **Slices:** `slices` gives a sprite depth, a voxel per slice. The editor shows it in a 3D panel, and
  the `slice` tool edits it.
- `voxelsOf` in `@anarkisti/dab/core` reads a sprite with slices as voxels.

## [0.2.0] - 2026-10-06

### Added

- `@anarkisti/dab/core`, for a game to draw its sprites with: `layers`, `pixels`, `assembly`,
  `frameAt` and the validator.
- `order_part`, an MCP tool, moves a part forward or back in the drawing order.

### Changed

- The package has no dependencies: installing it adds 1.3 MiB instead of 17.5 MiB.

### Fixed

- `read_sprite` lists parts in the order they are drawn.

## [0.1.0] - 2026-10-04

### Added

- `dab mcp`, an MCP server for drawing in a folder of sprites.
- `@anarkisti/dab/vite`, a Vite plugin that serves the editor in a project's dev server.

[Unreleased]: https://github.com/eetu/dab/compare/v0.2.6...HEAD
[0.2.6]: https://github.com/eetu/dab/compare/v0.2.5...v0.2.6
[0.2.5]: https://github.com/eetu/dab/compare/v0.2.4...v0.2.5
[0.2.4]: https://github.com/eetu/dab/compare/v0.2.3...v0.2.4
[0.2.3]: https://github.com/eetu/dab/compare/v0.2.2...v0.2.3
[0.2.2]: https://github.com/eetu/dab/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/eetu/dab/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/eetu/dab/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/eetu/dab/releases/tag/v0.1.0
