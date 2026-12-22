import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { filesApi } from "./api";
import { serveEditor } from "./editor";
import { listen } from "./listen";
import type { Store } from "./store";

// The editor on a port of its own, for a folder no dev server is serving:
// `dab edit`, and what `dab mcp` starts when the model is asked to open it.
// The same page and files API as the Vite plugin's, at the same paths.

export const BASE = "/__dab";
export const API = `${BASE}/api`;

/** The built editor, shipped beside the bundle. */
export const EDITOR = fileURLToPath(new URL("./editor/", import.meta.url));

export const hasEditor = (dir = EDITOR) => existsSync(path.join(dir, "index.html"));

/** Beside dab's own server (3060) and MCP (3061), away from Vite's 5173 and up. */
export const EDITOR_PORT = 3062;

/** Ports tried, counting up, before giving up. */
const TRIES = 20;

export type EditorListening = { server: Server; url: string };

/** Serve the editor for `store` on `port`, or the first free one above it. */
export async function listenEditor(
  store: Store,
  port = EDITOR_PORT,
  dir = EDITOR,
): Promise<EditorListening> {
  const api = filesApi(store);
  const editor = serveEditor(dir);
  for (let at = port; ; at++) {
    const server = createServer((req, res) => {
      const url = req.url ?? "/";
      if (url.startsWith(`${API}/`)) {
        req.url = url.slice(API.length);
        api(req, res);
      } else if (url.startsWith(`${BASE}/`)) {
        req.url = url.slice(BASE.length);
        editor(req, res);
      } else if (url === "/" || url === BASE) {
        res.writeHead(302, { location: `${BASE}/` }).end();
      } else {
        res.writeHead(404).end();
      }
    });
    try {
      // By address: `localhost` may be ::1, where the same port can be another program's.
      return { server, url: `http://127.0.0.1:${await listen(server, at)}${BASE}/` };
    } catch (e) {
      const taken = (e as NodeJS.ErrnoException).code === "EADDRINUSE";
      if (!taken || at + 1 >= port + TRIES) throw e;
    }
  }
}

/** Show a URL in the person's browser. Without one the URL still stands. */
export function browse(url: string): void {
  const [command, ...args] =
    process.platform === "darwin"
      ? ["open", url]
      : process.platform === "win32"
        ? ["cmd", "/c", "start", "", url]
        : ["xdg-open", url];
  const child = spawn(command, args, { stdio: "ignore", detached: true });
  child.on("error", () => {});
  child.unref();
}
