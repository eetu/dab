import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import { guard, say } from "./common";

/** Opens the editor on the folder in the person's browser, and says where it is. */
export type OpenEditor = () => Promise<string>;

export function registerEditor(server: McpServer, open: OpenEditor) {
  server.registerTool(
    "open_editor",
    {
      description:
        "Open the pixel editor on this folder in the person's browser, for them to watch you " +
        "draw or to draw themselves: every write shows up there as it is made. Use it when they " +
        "ask to see, watch or edit the sprites. Returns the URL.",
      inputSchema: {},
    },
    guard(async () => say(`the editor is open at ${await open()}`)),
  );
}
