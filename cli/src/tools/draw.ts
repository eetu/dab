import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  ellipsePoints,
  floodPoints,
  type Light,
  LIGHTS,
  linePoints,
  outlinePoints,
  rectPoints,
  samePoints,
  setPixels,
  shadeCells,
  type SpriteBody,
  TRANSPARENT,
} from "dab-core";
import { z } from "zod";

import type { Store } from "../store";
import { fail } from "../store";
import { checkChars, checkFrame, unspaced } from "../text";
import { arg, type Plan, registerWrite } from "./common";

type Cell = readonly [number, number, string];

/**
 * Put cells down on one frame through core's `setPixels`, a call per character.
 * The last word on a cell wins; cells off the grid are reported, and a write
 * that lands nowhere is refused rather than reported as done.
 */
function paint(
  n: SpriteBody,
  frame: number,
  cells: Iterable<Cell>,
  ctx: Parameters<Plan["fn"]>[1],
  onto?: (ch: string) => boolean,
): SpriteBody {
  const last = new Map<string, Cell>();
  const off: Cell[] = [];
  for (const c of cells) {
    const [x, y] = c;
    if (x < 0 || y < 0 || x >= n.w || y >= n.h) off.push(c);
    else last.set(`${x},${y}`, c);
  }
  const grid = `${n.w}×${n.h} (x 0–${n.w - 1}, y 0–${n.h - 1})`;
  if (!last.size) fail(`every cell is off ${ctx.label}, which is ${grid}`);
  if (off.length) {
    const some = off
      .slice(0, 6)
      .map(([x, y]) => `(${x},${y})`)
      .join(" ");
    ctx.notes.push(
      `${off.length} cell${off.length === 1 ? " was" : "s were"} off the ${grid} grid and skipped: ${some}${off.length > 6 ? " …" : ""}`,
    );
  }
  const byChar = new Map<string, [number, number][]>();
  for (const [x, y, ch] of last.values()) {
    if (!byChar.has(ch)) byChar.set(ch, []);
    byChar.get(ch)!.push([x, y]);
  }
  let rows = n.frames[frame];
  for (const [ch, pts] of byChar) rows = setPixels(rows, pts, ch);
  ctx.drew(
    [...last.values()].map(([x, y]) => [x, y]),
    onto,
  );
  const frames = [...n.frames];
  frames[frame] = rows;
  return { ...n, frames };
}

const ch = z.string().length(1).describe("A palette key, or . to erase");
const region = {
  x: z.number().int().optional(),
  y: z.number().int().optional(),
  w: z.number().int().min(1).optional(),
  h: z.number().int().min(1).optional(),
};
const chars = z
  .string()
  .min(1)
  .optional()
  .describe("The thing meant is the cells of these characters; default all that is drawn");

/** Whether a cell is of the thing those characters mean. */
const isOf = (chars?: string) => (there: string) =>
  there !== TRANSPARENT && (chars?.includes(there) ?? true);

/** The region given, out to the node's edges where it does not say. */
const boxOf = (n: SpriteBody, a: { x?: number; y?: number; w?: number; h?: number }) => {
  const [x, y] = [a.x ?? 0, a.y ?? 0];
  return { x, y, w: a.w ?? n.w - x, h: a.h ?? n.h - y };
};

export function registerDraw(server: McpServer, store: Store) {
  registerWrite(
    server,
    store,
    "set_pixels",
    {
      description:
        "Set cells of one frame. Each entry is [x, y, ch]: zero-based in the node's pixels, ch a " +
        "palette key or . to erase. Later entries win over earlier ones for the same cell.",
      inputSchema: {
        file: arg.file,
        version: arg.version,
        node: arg.node,
        frame: arg.frame,
        pixels: z.array(z.tuple([z.number().int(), z.number().int(), ch])).min(1),
        mirror: arg.mirror,
        variant: arg.variant,
        show: arg.show,
      },
    },
    (a) => ({
      node: a.node,
      frame: a.frame,
      show: a.show,
      mirror: a.mirror,
      variant: a.variant,
      fn: (n, ctx) => {
        checkFrame(n, ctx.label, a.frame);
        checkChars(
          n,
          ctx.label,
          a.pixels.map((p) => p[2]),
        );
        return paint(n, a.frame, a.pixels, ctx);
      },
    }),
  );

  registerWrite(
    server,
    store,
    "draw",
    {
      description:
        "Draw a shape on one frame with one character, as the editor's tools do: a line from " +
        "(x0,y0) to (x1,y1), a rect or an ellipse inside that box (filled or outline), or a fill " +
        "of the 4-connected area of one character at (x0,y0), or with `all` of every cell of it.",
      inputSchema: {
        file: arg.file,
        version: arg.version,
        node: arg.node,
        frame: arg.frame,
        shape: z.enum(["line", "rect", "ellipse", "fill"]),
        x0: z.number().int(),
        y0: z.number().int(),
        x1: z.number().int().optional(),
        y1: z.number().int().optional(),
        filled: z.boolean().optional().describe("rect and ellipse: fill the inside; default false"),
        all: z
          .boolean()
          .optional()
          .describe("fill: every cell of that character on the frame, connected or not"),
        ch,
        mirror: arg.mirror,
        variant: arg.variant,
        show: arg.show,
      },
    },
    (a) => ({
      node: a.node,
      frame: a.frame,
      show: a.show,
      mirror: a.mirror,
      variant: a.variant,
      fn: (n, ctx) => {
        checkFrame(n, ctx.label, a.frame);
        checkChars(n, ctx.label, [a.ch]);
        const seen = ctx.seen(a.frame);
        const points = shape(seen, a);
        const was = seen[a.y0]?.[a.x0];
        return paint(
          n,
          a.frame,
          points.map(([x, y]) => [x, y, a.ch] as const),
          ctx,
          a.shape === "fill" ? (there) => there === was : undefined,
        );
      },
    }),
  );

  registerWrite(
    server,
    store,
    "outline",
    {
      description:
        "Draw a line in one character round what is drawn on one frame, holes included: on the empty " +
        "cells beside it, or `inside`, on its own edge. `chars` says which characters the thing is, " +
        "to outline one piece among others. x/y/w/h: only the part of the line in that region.",
      inputSchema: {
        file: arg.file,
        version: arg.version,
        node: arg.node,
        frame: arg.frame,
        ch,
        side: z.enum(["outside", "inside"]).optional().describe("Default outside"),
        chars,
        corners: z
          .boolean()
          .optional()
          .describe(
            "Square at the corners too, where the line would step diagonally; default false",
          ),
        over: z
          .boolean()
          .optional()
          .describe("outside: also over what else is drawn beside the thing; default false"),
        ...region,
        mirror: arg.mirror,
        variant: arg.variant,
        show: arg.show,
      },
    },
    (a) => ({
      node: a.node,
      frame: a.frame,
      show: a.show,
      mirror: a.mirror,
      variant: a.variant,
      fn: (n, ctx) => {
        checkFrame(n, ctx.label, a.frame);
        checkChars(n, ctx.label, [a.ch]);
        const { chars, side, corners, over } = a;
        const whole = [a.x, a.y, a.w, a.h].every((v) => v === undefined);
        const box = whole ? undefined : boxOf(n, a);
        const rows = ctx.seen(a.frame);
        const points = outlinePoints(rows, { chars, side, corners, over, box });
        if (!points.some(([x, y]) => x >= 0 && y >= 0 && x < n.w && y < n.h)) {
          fail(
            outlinePoints(rows, { chars, side: "inside" }).length
              ? `there is no empty cell beside it${box ? " in that region" : ""} on the ${n.w}×${n.h} grid: ` +
                  `side inside draws on its own edge, \`over\` over what is beside it, and the ` +
                  `transform tool's pad makes room`
              : `there is nothing${chars ? ` in ${chars}` : ""} on frame ${a.frame} of ${ctx.label} to outline`,
          );
        }
        const cells = points.map(([x, y]) => [x, y, a.ch] as const);
        const own = isOf(chars);
        const drawn = isOf();
        const beside = (there: string) => !own(there) && (!!over || !drawn(there));
        return paint(n, a.frame, cells, ctx, side === "inside" ? own : beside);
      },
    }),
  );

  registerWrite(
    server,
    store,
    "shade",
    {
      description:
        "Colour what is drawn on one frame in bands from light to dark, following its form: along " +
        "each line the light takes, the bands go from where the thing begins to where it ends. " +
        "`chars` says which characters to colour, so that an outline, a window or lettering stays. " +
        "x/y/w/h: only what is in that region, measured there. What hangs under a hull or stands on " +
        "it is a form of its own: shade each by itself.",
      inputSchema: {
        file: arg.file,
        version: arg.version,
        node: arg.node,
        frame: arg.frame,
        bands: z
          .string()
          .min(1)
          .describe(
            'Palette keys from the lit side to the far one, e.g. "LMD"; . leaves that band as it is',
          ),
        from: z
          .enum(LIGHTS as [Light, ...Light[]])
          .optional()
          .describe("Where the light is; default top"),
        widths: z
          .array(z.number().positive())
          .optional()
          .describe("How wide each band is beside the others, e.g. [1, 3, 2]; default alike"),
        chars,
        ...region,
        mirror: arg.mirror,
        variant: arg.variant,
        show: arg.show,
      },
    },
    (a) => ({
      node: a.node,
      frame: a.frame,
      show: a.show,
      mirror: a.mirror,
      variant: a.variant,
      fn: (n, ctx) => {
        checkFrame(n, ctx.label, a.frame);
        checkChars(n, ctx.label, a.bands);
        const { bands, from, widths, chars } = a;
        if (widths && widths.length !== bands.length)
          fail(`there are ${bands.length} bands and ${widths.length} widths; give one for each`);
        const shape = { bands, from, widths, chars, box: boxOf(n, a) };
        const cells = shadeCells(ctx.seen(a.frame), shape);
        if (!cells.length)
          fail(
            `there is nothing${chars ? ` in ${chars}` : ""} there on frame ${a.frame} of ${ctx.label} to shade`,
          );
        return paint(n, a.frame, cells, ctx, isOf(chars));
      },
    }),
  );

  registerWrite(
    server,
    store,
    "put_rows",
    {
      description:
        "Write a block of rows onto one frame with its top-left at (x, y) — the way to draw " +
        "anything larger than a few cells. Rows are strings of palette keys; . erases unless " +
        "`matte`, where it leaves what is there. Spaces are ignored, so a read_frame grid's rows " +
        "can be written back without the ruler's row numbers.",
      inputSchema: {
        file: arg.file,
        version: arg.version,
        node: arg.node,
        frame: arg.frame,
        x: z.number().int().optional().describe("Left column; default 0"),
        y: z.number().int().optional().describe("Top row; default 0"),
        rows: z.array(z.string()).min(1),
        matte: z.boolean().optional().describe(". is a gap rather than an eraser; default false"),
        mirror: arg.mirror,
        variant: arg.variant,
        show: arg.show,
      },
    },
    (a) => ({
      node: a.node,
      frame: a.frame,
      show: a.show,
      mirror: a.mirror,
      variant: a.variant,
      fn: (n, ctx) => {
        checkFrame(n, ctx.label, a.frame);
        const rows = unspaced(a.rows);
        checkChars(n, ctx.label, rows.join(""));
        const x0 = a.x ?? 0;
        const y0 = a.y ?? 0;
        const cells: Cell[] = [];
        rows.forEach((row, j) => {
          for (let i = 0; i < row.length; i++) {
            if (a.matte && row[i] === TRANSPARENT) continue;
            cells.push([x0 + i, y0 + j, row[i]]);
          }
        });
        if (!cells.length) fail("those rows hold nothing to write: every cell is a matte .");
        return paint(n, a.frame, cells, ctx);
      },
    }),
  );
}

function shape(
  rows: string[],
  a: {
    shape: "line" | "rect" | "ellipse" | "fill";
    x0: number;
    y0: number;
    x1?: number;
    y1?: number;
    filled?: boolean;
    all?: boolean;
  },
): [number, number][] {
  if (a.shape === "fill") {
    const pts = (a.all ? samePoints : floodPoints)(rows, a.x0, a.y0);
    if (!pts.length) fail(`(${a.x0},${a.y0}) is off the grid; a fill starts inside it`);
    return pts;
  }
  if (a.x1 === undefined || a.y1 === undefined)
    fail(`a ${a.shape} needs x1 and y1 as well as x0 and y0`);
  if (a.shape === "line") return linePoints(a.x0, a.y0, a.x1, a.y1);
  if (a.shape === "rect") return rectPoints(a.x0, a.y0, a.x1, a.y1, !!a.filled);
  return ellipsePoints(a.x0, a.y0, a.x1, a.y1, !!a.filled);
}
