import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import pkg from "../package.json" with { type: "json" };
import type { Store } from "./store";
import { registerBatch } from "./tools/batch";
import { registerDraw } from "./tools/draw";
import { registerEdit } from "./tools/edit";
import { type OpenEditor, registerEditor } from "./tools/editor";
import { registerHistory } from "./tools/history";
import { registerLook } from "./tools/look";
import { registerRead } from "./tools/read";

const INSTRUCTIONS = `dab sprites: JSON files of rows of characters plus the palette they mean.
- Coordinates are zero-based, x right and y down, in the pixels of the node named.
- A node is the sprite (omit \`node\`), a part by path ("doorL/handle"), or a level ("@far").
- Every read returns a version; every write must quote the one it was based on, and answers
  with the next. The editor saves as the person draws, so a refused write is most often them
  drawing: \`diff\` from your version shows what, and the edit goes on top of it.
- Rows are the working representation: read_frame to see coordinates, put_rows / set_pixels /
  draw to write. render is for looking — at a frame, a strip, or a lineup of sprites at one scale.
- One write is one change in the file and one undo step in the editor, so a change made of
  several edits goes in one \`batch\`.
- A solid form is quickest as shapes: draw it filled in one colour, \`shade\` it, then \`outline\` it.
- A subject with pieces that move on their own (doors, wheels, debris) is easiest drawn whole,
  so its light and outline read as one, and then cut apart with \`part\` lift, from \`seeds\` where a
  neighbour has the same colours. \`render\` with a \`pose\` shows the pieces moved without moving them.
- What is hidden can still be drawn: a far leg whole, a body whole under the near legs.
  order_part sets who covers whom, a part going behind its parent's grid or in front.
- A sprite in depth is slices, each a node ("#1", "#2", …) a voxel further back than the sprite's
  own grid, slice 0. The person's editor calls them layers, and levels sizes. A part of it
  begins on one of them (\`part\` with the slice as its node, \`move_part\` z) and reaches as deep as
  it is itself.
- A sprite that a script writes may have been drawn on since. Write the script's new art to another
  file, and \`rebase\` puts those edits on it.`;

/** The tools over `store`; `open_editor` is there when there is an editor to open. */
export function createServer(store: Store, openEditor?: OpenEditor): McpServer {
  const server = new McpServer(
    { name: "dab", version: pkg.version },
    { instructions: INSTRUCTIONS },
  );
  registerRead(server, store);
  registerLook(server, store);
  registerDraw(server, store);
  registerEdit(server, store);
  registerHistory(server, store);
  registerBatch(server, store);
  if (openEditor) registerEditor(server, openEditor);
  return server;
}
