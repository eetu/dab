import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  bestOffset,
  carryEdits,
  type CellEdit,
  decalNames,
  decalsOf,
  frameEdits,
  fromJson,
  isPartRef,
  mirrorSide,
  opposite,
  recutSlices,
  type Resolve,
  type Side,
  SIDES,
  sidesOf,
  sliceBody,
  sliceOf,
  type SpriteBody,
  type SpriteFile,
  uncuttable,
  wayOf,
} from "dab-core";
import { z } from "zod";

import { fail, type Store } from "../store";
import { checkFrame, findNode, parseNode, ruled, where } from "../text";
import { arg, guard, registerWrite, say, summarise } from "./common";

// What changed, and carrying it: the two questions a model has after a person
// has drawn in the editor. Both are measured from a version this server has
// read or written — the one the model last saw — since that is what "what did
// they change" means.

/** In place of a version: the file as git last committed it. */
const COMMITTED = "committed";
const since = z
  .string()
  .describe(`A version you read or wrote earlier, or "${COMMITTED}": as git has it`);

/** The file as it was at `version`, from what this server has seen. */
function earlier(store: Store, file: string, version: string): SpriteFile {
  return parsedAt(
    store.textAt(file, version) ??
      fail(
        `${file} at version ${version} is not one this server has seen — it keeps every version ` +
          `it read or wrote since it started. Read the file now, and measure from that.`,
        "missing",
      ),
    file,
    version,
  );
}

function parsedAt(text: string, file: string, version: string): SpriteFile {
  const parsed = fromJson(text);
  if ("errors" in parsed) fail(`${file} at version ${version} no longer parses as a sprite`);
  return parsed.sprite;
}

/** Every node of a sprite with its path: the sprite, its slices, its levels, its own parts. */
function nodes(s: SpriteBody): Map<string, SpriteBody> {
  const out = new Map<string, SpriteBody>([["", s]]);
  s.slices?.forEach((_, i) => out.set(`#${i + 1}`, sliceBody(s, i + 1)!));
  for (const l of s.levels ?? []) out.set(`@${l.name}`, l);
  const walk = (n: SpriteBody, path: string[]) => {
    for (const p of n.parts ?? []) {
      if (isPartRef(p)) continue;
      const sub = [...path, p.name];
      out.set(sub.join("/"), p);
      walk(p, sub);
    }
  };
  walk(s, []);
  return out;
}

/** Up to this many of a node's frames are shown as grids, a sprite's slices counted with its own;
 *  the rest are named. */
const SHOWN = 4;

/** `a` cut the way `b` is, so that the same slice is the same place in the thing, and what to say
 *  of it. Slices only stacked another way turn the thing, and stay as they are drawn. */
function cutAs(
  a: SpriteFile,
  b: SpriteFile,
  resolve: Resolve,
): { before: SpriteFile; said?: string } {
  const [was, is] = [wayOf(a), wayOf(b)];
  if (was === is || uncuttable(a, resolve) || uncuttable(b, resolve)) return { before: a };
  const drawn = (s: SpriteFile) => JSON.stringify([s.frames, s.slices?.map((l) => l.frames)]);
  return drawn(a) === drawn(b)
    ? { before: a, said: `slices ${was} → ${is}: as drawn, so the thing is turned` }
    : {
        before: recutSlices(a, is, resolve),
        said: `cut ${was} → ${is}; compared as it is cut now`,
      };
}

/** What became what, the most first. */
function swaps(cells: readonly CellEdit[]): string {
  const n = new Map<string, number>();
  for (const { was, now } of cells) n.set(`${was}→${now}`, (n.get(`${was}→${now}`) ?? 0) + 1);
  const most = [...n].sort((x, y) => y[1] - x[1]);
  const named = most.slice(0, 6).map(([swap, count]) => `${swap} ${count}`);
  return named.join(", ") + (most.length > 6 ? " …" : "");
}

/** Each changed frame, before and after; `shown` counts the grids. */
function frameDiff(a: SpriteBody, b: SpriteBody, shown: { n: number }): string[] {
  const out: string[] = [];
  if (a.w !== b.w || a.h !== b.h) return out;
  for (let f = 0; f < Math.min(a.frames.length, b.frames.length); f++) {
    const cells = frameEdits(a.frames[f], b.frames[f]);
    if (!cells.length) continue;
    const xs = cells.map((c) => c.x);
    const ys = cells.map((c) => c.y);
    const x0 = Math.max(0, Math.min(...xs) - 1);
    const y0 = Math.max(0, Math.min(...ys) - 1);
    const x1 = Math.min(b.w - 1, Math.max(...xs) + 1);
    const y1 = Math.min(b.h - 1, Math.max(...ys) + 1);
    const head =
      `frame ${f}: ${cells.length} cell${cells.length === 1 ? "" : "s"}, ` +
      `x ${x0}–${x1}, y ${y0}–${y1} (${swaps(cells)})`;
    if (shown.n++ >= SHOWN) {
      out.push(head);
      continue;
    }
    const crop = (rows: string[]) => rows.slice(y0, y1 + 1).map((r) => r.slice(x0, x1 + 1));
    out.push(
      `${head}\nbefore:\n${ruled(crop(a.frames[f]), x0, y0)}\nafter:\n${ruled(crop(b.frames[f]), x0, y0)}`,
    );
  }
  return out;
}

export function registerHistory(server: McpServer, store: Store) {
  const from = async (file: string, version: string): Promise<SpriteFile> => {
    if (version !== COMMITTED) return earlier(store, file, version);
    const text = await store.committed(file);
    return parsedAt(text ?? fail(`${file} is not committed in git`, "missing"), file, version);
  };

  server.registerTool(
    "diff",
    {
      description:
        "What changed in a file between a version you read or wrote and now (or `to`): per " +
        "node — the sprite, its slices, its parts, its levels — the size, palette and animation " +
        "changes, and each changed frame's cells: what became what, and the first few before and " +
        "after, ruled. Slices cut another way since are compared place for place. The way to see " +
        "what the person drew in the editor since you last looked.",
      inputSchema: {
        file: arg.file,
        from: since,
        to: z.string().optional().describe("Another version to compare with; default: now"),
        node: z.string().optional().describe("Only this node and what is inside it"),
      },
    },
    guard(async (a) => {
      const now = a.to ? null : await store.load(a.file);
      const after = now?.sprite ?? earlier(store, a.file, a.to!);
      const label = now?.file ?? a.file;
      const old = await from(a.file, a.from);
      const [theirs, ours] = await Promise.all(
        [old, after].map((sprite) => store.resolver({ file: label, sprite })),
      );
      const { before, said } = cutAs(old, after, (name) => theirs(name) ?? ours(name));
      const toVersion = now?.version ?? a.to!;
      const only = parseNode(a.node).join("/");
      const inside = (key: string) => !a.node || key === only || key.startsWith(`${only}/`);
      const was = nodes(before);
      const is = nodes(after);
      const lines: string[] = said ? [said] : [];
      const own = { n: 0 };
      for (const key of new Set([...was.keys(), ...is.keys()])) {
        if (!inside(key)) continue;
        const name = where(label, key ? key.split("/") : []);
        const x = was.get(key);
        const y = is.get(key);
        if (!x) lines.push(`${name}: added, ${y!.w}×${y!.h}`);
        else if (!y) lines.push(`${name}: removed`);
        else {
          // A slice has the sprite's palette, animations and size: those are said once, there.
          const slice = key.startsWith("#");
          const shown = slice || !key ? own : { n: 0 };
          const decals = [...new Set([...decalNames(x), ...decalNames(y)])].flatMap((v) =>
            frameDiff(decalsOf(x, v), decalsOf(y, v), shown).map((l) => `decals of ${v}, ${l}`),
          );
          const d = [...(slice ? [] : summarise(x, y)), ...frameDiff(x, y, shown), ...decals];
          if (d.length) lines.push(`${name}:`, ...d.map((l) => l.replace(/^/gm, "  ")));
        }
      }
      return say(
        `${label}: version ${a.from} → ${toVersion}`,
        ...(lines.length ? lines : ["no change"]),
      );
    }),
  );

  registerWrite(
    server,
    store,
    "carry",
    {
      description:
        "Carry what changed on one frame since an earlier version to other frames — spots " +
        "painted on frame 0 of a walk, onto the rest of it. Each target frame takes the edit " +
        "at an offset: dx/dy as given, or found — where what surrounded the edit is found " +
        "again, within `search` cells (default 4). An edited cell lands only where the target " +
        "still has what it replaced, unless `force`; the rest is reported: cells off the grid, " +
        "and cells the frame has moved on from.",
      inputSchema: {
        file: arg.file,
        version: arg.version,
        node: arg.node,
        from: since,
        frame: arg.frame.describe("The frame the edit was made on"),
        to: z
          .array(
            z.object({
              frame: arg.frame,
              dx: z.number().int().optional(),
              dy: z.number().int().optional(),
            }),
          )
          .min(1),
        search: z.number().int().min(0).max(16).optional(),
        force: z.boolean().optional().describe("Paint over what the target has; default false"),
      },
    },
    async (a) => {
      const base = await from(a.file, a.from);
      return {
        node: a.node,
        fn: (n, { label, notes }) => {
          const was = findNode(base, `${label} at ${a.from}`, parseNode(a.node));
          checkFrame(n, label, a.frame);
          checkFrame(was, `${label} at ${a.from}`, a.frame);
          const edits = frameEdits(was.frames[a.frame], n.frames[a.frame]);
          if (!edits.length) {
            fail(`frame ${a.frame} of ${label} is as it was at ${a.from} — nothing to carry`);
          }
          const frames = [...n.frames];
          for (const t of a.to) {
            checkFrame(n, label, t.frame);
            const found =
              t.dx === undefined || t.dy === undefined
                ? bestOffset(was.frames[a.frame], edits, n.frames[t.frame], a.search ?? 4)
                : null;
            const dx = t.dx ?? found!.dx;
            const dy = t.dy ?? found!.dy;
            const r = carryEdits(frames[t.frame], edits, dx, dy, { match: !a.force });
            frames[t.frame] = r.rows;
            const moved = r.mismatched
              .slice(0, 6)
              .map((m) => `(${m.x},${m.y}) has ${m.has}, not ${m.want}`)
              .join("; ");
            notes.push(
              `frame ${t.frame} at (${dx},${dy})` +
                (found ? `, found: ${found.matched}/${found.of} around the edit matched` : "") +
                `: ${r.placed.length} of ${edits.length} placed` +
                (r.off ? `, ${r.off} off the grid` : "") +
                (r.mismatched.length
                  ? `, ${r.mismatched.length} where the frame has moved on — ${moved}${r.mismatched.length > 6 ? " …" : ""}`
                  : ""),
            );
          }
          return { ...n, frames };
        },
      };
    },
  );
  registerWrite(
    server,
    store,
    "mirror",
    {
      description:
        "Draw one half over the other as its mirror image, for a thing drawn on one side only: " +
        "`from` is the side to keep, of the thing as it stands, whichever way its slices are cut " +
        "(front and back are for a sprite with slices). With `since`, only what that side has " +
        "had drawn since a version goes over, and what only the other side has had drawn stays. " +
        "The middle is the grid's unless `at` says. Narrow it to a region (x, y, w, h), to " +
        "`slices` or to `frames`. Holes go over as well as cells.",
      inputSchema: {
        file: arg.file,
        version: arg.version,
        node: arg.node,
        from: z.enum(SIDES as [Side, ...Side[]]),
        since: since.optional(),
        at: z
          .number()
          .multipleOf(0.5)
          .optional()
          .describe("The middle: a column, row or slice, or a half between two of them"),
        x: z.number().int().min(0).optional(),
        y: z.number().int().min(0).optional(),
        w: z.number().int().min(1).optional(),
        h: z.number().int().min(1).optional(),
        slices: z.array(z.number().int().min(0)).optional().describe("0 is the sprite's own grid"),
        frames: z.array(arg.frame).optional(),
      },
    },
    async (a) => {
      const path = parseNode(a.node);
      if (sliceOf(path) !== null) {
        fail(
          `a slice is one layer of the sprite: leave node out, and pass slices [${path[0].slice(1)}]`,
        );
      }
      const base = a.since ? await from(a.file, a.since) : null;
      return {
        node: a.node,
        fn: (n, { label, notes }) => {
          const has = sidesOf(n);
          if (!has.includes(a.from)) {
            fail(`${label} has no ${a.from} half; it can be mirrored from ${has.join(", ")}`);
          }
          for (const f of a.frames ?? []) checkFrame(n, label, f);
          const was = base ? findNode(base, `${label} at ${a.since}`, path) : undefined;
          const [x0, y0] = [a.x ?? 0, a.y ?? 0];
          const [x1, y1] = [x0 + (a.w ?? n.w), y0 + (a.h ?? n.h)];
          const done = mirrorSide(n, a.from, {
            at: a.at,
            frames: a.frames,
            since: was,
            only: (x, y, slice) =>
              x >= x0 && x < x1 && y >= y0 && y < y1 && (a.slices?.includes(slice) ?? true),
          });
          const to = opposite(a.from);
          notes.push(
            `${done.changed} cells of the ${to} drawn from the ${a.from}, ${done.over} of them over ` +
              `something else`,
          );
          if (done.kept) notes.push(`${done.kept} only the ${to} has had drawn since are left`);
          if (done.off) notes.push(`${done.off} would be off the grid`);
          if (n.parts?.length)
            notes.push("its parts are placed over it, not drawn into it, so they stay");
          return done.body;
        },
      };
    },
  );
}
