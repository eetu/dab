import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { browse, EDITOR_PORT, type EditorListening, hasEditor, listenEditor } from "./editorport";
import { close } from "./listen";
import { createServer } from "./server";
import { Store } from "./store";

// `dab <command>` on a sprite folder: --root, or $DAB_ROOT, or where it is run.
// The editor is on --port, or $DAB_PORT, or 3062, or the next one free.

const USAGE = `usage: dab <command> [--root DIR] [--port N]

  mcp    an MCP server on stdio over the sprites in DIR (default: $DAB_ROOT, or here)
  edit   the pixel editor on DIR, in your browser

  --port   where the editor starts looking for a free port (default: $DAB_PORT, or ${EDITOR_PORT})`;

async function mcp(store: Store, port: number) {
  let editor: Promise<EditorListening> | null = null;
  const openEditor = async () => {
    editor ??= listenEditor(store, port);
    const { url } = await editor;
    browse(url);
    return url;
  };
  // The client going away ends the process, which an open editor would keep.
  process.stdin.once("end", () => void editor?.then(({ server }) => close(server)));
  await createServer(store, hasEditor() ? openEditor : undefined).connect(
    new StdioServerTransport(),
  );
  // stdout is the protocol; anything for a person goes to stderr.
  console.error(`dab: serving MCP over ${store.root}`);
}

async function edit(store: Store, port: number) {
  const { url } = await listenEditor(store, port);
  console.log(`dab: ${url}  (${store.root})`);
  browse(url);
}

const COMMANDS: Record<string, (store: Store, port: number) => Promise<void>> = { mcp, edit };

async function main(argv: string[]) {
  const [command, ...rest] = argv;
  const run = command ? COMMANDS[command] : undefined;
  if (!run) {
    console.error(USAGE);
    process.exit(command ? 2 : 0);
  }
  const option = (name: string) => {
    const at = rest.indexOf(name);
    return at >= 0 ? rest[at + 1] : undefined;
  };
  const root = option("--root") ?? process.env.DAB_ROOT ?? process.cwd();
  const asked = option("--port") ?? process.env.DAB_PORT;
  const port = asked === undefined ? EDITOR_PORT : Number(asked);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error(`no such port: ${asked}`);
  await run(await Store.open(root), port);
}

main(process.argv.slice(2)).catch((e: unknown) => {
  console.error(`dab: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
