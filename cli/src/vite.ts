import path from "node:path";

import type { Plugin } from "vite";

import { filesApi } from "./api";
import { serveEditor } from "./editor";
import { API, BASE, browse, EDITOR, hasEditor } from "./editorport";
import { close } from "./listen";
import { listenMcp, MCP_PORT } from "./mcpport";
import { Store } from "./store";

// dab in a Vite project's dev server: the editor at /__dab/ and the sprite
// folder it edits at /__dab/api — any browser, no folder picker, and a change
// written by anything else shows up in the open editor — and MCP on its own
// port, the same in every project. Dev only: a build never sees it.

export { API, BASE };

export type Options = {
  /** The sprite folder, relative to the Vite root. */
  sprites: string;
  /** The port MCP is served on — one for every project, registered once — or
   *  false for none. Default 3061. */
  mcp?: number | false;
};

export default function dab(options: Options): Plugin {
  return {
    name: "dab",
    apply: "serve",
    async configureServer(server) {
      const store = await Store.open(path.resolve(server.config.root, options.sprites));
      const log = server.config.logger;
      server.middlewares.use(API, filesApi(store));
      const built = hasEditor();
      const url = (p: string) => {
        const at = server.resolvedUrls?.local[0];
        return at ? new URL(p.slice(1), at).href : p;
      };
      const openEditor = async () => {
        browse(url(`${BASE}/`));
        return url(`${BASE}/`);
      };
      if (built) {
        const editor = serveEditor(EDITOR);
        server.middlewares.use(BASE, (req, res, next) => {
          // The editor's assets are addressed under /__dab/, so its page must be
          // too: /__dab alone would resolve them against the wrong folder.
          if (req.url === "" || req.url === "/" || !req.url) {
            if ((req.originalUrl ?? "").replace(/\?.*$/, "") === BASE) {
              res.writeHead(302, { location: `${BASE}/` }).end();
              return;
            }
          }
          editor(req, res, next);
        });
      }
      const port = options.mcp ?? MCP_PORT;
      const mcp =
        port === false ? null : await listenMcp(store, port, built ? openEditor : undefined);
      if (mcp?.server) server.httpServer?.once("close", () => close(mcp.server));

      server.httpServer?.once("listening", () => {
        // After Vite's own banner, which is printed once it is listening.
        setTimeout(() => {
          log.info(
            built
              ? `  ➜  dab:     ${url(`${BASE}/`)}  (${store.root})`
              : `  ➜  dab:     ${API} serves ${store.root}; the editor is not built`,
          );
          if (mcp?.server) {
            log.info(`  ➜  MCP:     ${mcp.url}  — once, for every project:`);
            log.info(`              claude mcp add --transport http dab ${mcp.url}`);
          } else if (mcp) {
            log.info(
              `  ➜  MCP:     port ${port} is drawing in ${mcp.holder ?? "something else"} —` +
                ` stop that dev server to draw here`,
            );
          }
        }, 0);
      });
    },
  };
}
