# Security

dab is a pixel editor that runs in the browser. There are no accounts, and dab's
servers hold no data of their own. The threat model covers what the page can reach on
the machine it runs on, what a file opened in it can do, and who can reach a sprite
folder that dab serves from a project.

## Where dab runs

- **The hosted editor** is a static page, on GitHub Pages or from the backend's
  container. The backend serves the page and an unauthenticated `/status`, sets
  `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`, and reads no
  cookies or request bodies. A self-hosted instance relies on the proxy in front of it
  for access control.
- **The npm package** runs on a developer's machine: the Vite plugin in the project's
  dev server, `dab edit`, and `dab mcp`. All three read and write one sprite folder.

## Trust boundaries

- **A folder opened in the hosted editor** goes through the browser's File System
  Access API. The user grants one folder to one origin, the page cannot widen that
  grant, and the browser asks again before writing after a restart. The folder handle
  is kept in IndexedDB.
- **A folder served by the package** is reached over HTTP without a token, at
  `/__dab/api` for the editor and on port 3061 for MCP.
  - Both answer requests from the same machine only, and only when they are addressed
    to `localhost` or a loopback address. Neither the local network (`vite --host`) nor
    DNS rebinding gets through.
  - A path that leads out of the folder is refused, through a symlink too. Only valid
    sprites are written, and a write must name the version it replaces.
  - dab sends no CORS headers, so the browser keeps other sites out. The API in a dev
    server also has that server's CORS setting, as described under accepted risks.
- **Files opened in the editor** are parsed as data and never evaluated, whether they
  are sprites (`.json`) or palettes (`.hex`, `.gpl`). A sprite that fails validation is
  refused with its errors.
- **Browser storage** holds the working draft, the last saved state and the editor's
  preferences, on the origin that serves the page. Anyone with the browser profile can
  read them.
- **Third parties** are not involved. The page loads no CDN, analytics, embeds or
  remote fonts, and it makes exports itself.

## Secrets

dab has none. `DAB_BIND` and `DAB_STATIC_DIR` are the backend's only settings besides
its log level, and `backend/.env` is gitignored. The container runs as UID 1000 on
`scratch`.

## Accepted risks

- **No Content-Security-Policy.** The page loads only its own bundle, so a policy would
  mostly describe what is already true. Revisit this when the page loads anything from a
  third party.
- **Any program on the machine can use a served folder.** Such a program can usually
  write the files directly as well.
- **A dev server with CORS open to every site opens the sprite folder too.** Vite allows
  only local origins by default, but with `server.cors: true` any page in the same
  browser can read and change the sprites while the dev server runs.

## Out of scope

Isolation between users, rate limiting, and protecting a sprite from someone who already
has the browser profile or the folder.

## Reporting

dab is a personal project. Please report a vulnerability privately to the maintainer
rather than in a public issue.
