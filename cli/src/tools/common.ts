import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import {
  decalCount,
  decalNames,
  decalsOf,
  drawOrder,
  type Flip,
  HALVES,
  type Halves,
  halvesOf,
  levelOf,
  mirrorCells,
  type Resolve,
  rowsIn,
  sliceOf,
  type SpriteBody,
  type SpriteFile,
  TRANSPARENT,
  withDecals,
  withNode,
} from "dab-core";
import { z } from "zod";

import { checkVersion, fail, type Store, ToolError } from "../store";
import { changed, checkVariant, findNode, parseNode, ruled, where } from "../text";

export type Result = CallToolResult;

export const say = (...lines: (string | false | undefined)[]): Result => ({
  content: [{ type: "text", text: lines.filter(Boolean).join("\n") }],
});

/** A tool body whose refusals come back as an error the model can read and
 *  act on, rather than as a protocol failure. */
export const guard =
  <A>(fn: (args: A) => Promise<Result>) =>
  async (args: A): Promise<Result> => {
    try {
      return await fn(args);
    } catch (e) {
      if (e instanceof ToolError) return { ...say(e.message), isError: true };
      throw e;
    }
  };

export const arg = {
  file: z.string().describe("A sprite in the folder: `car`, `car.json` or `cars/car.json`"),
  node: z
    .string()
    .optional()
    .describe('Which node: omit for the sprite, "doorL/handle" for a part, "@far" for a level'),
  frame: z.number().int().min(0).describe("Frame index, from 0"),
  version: z
    .string()
    .describe(
      "The version your last read of this file returned. A write against an older one is refused",
    ),
  variant: z
    .string()
    .optional()
    .describe(
      "Draw this variant's decals instead: cells that it alone has, over the drawing and only " +
        "where that has something. Its own colours are keys here too, and . takes a decal off",
    ),
  show: z.boolean().optional().describe("Also return the changed cells as a ruled grid"),
  mirror: z
    .array(z.enum(HALVES as [Halves, ...Halves[]]))
    .min(1)
    .optional()
    .describe(
      "Draw it on the other half too, as its mirror image: over which two halves of the thing as " +
        "it stands, whichever way its slices are cut. What else differs between them stays",
    ),
};

export type Target = { file: string; version: string };

type Cell = readonly [x: number, y: number];
type Context = {
  label: string;
  notes: string[];
  /** What a part that borrows a sprite draws. */
  resolve: Resolve;
  /** A frame as it is seen: where decals are drawn, with them on the drawing. */
  seen: (frame: number) => string[];
  /** What a tool that draws drew: for `mirror`, which goes over what `onto` says yes to alone. */
  drew: (cells: Cell[], onto?: (ch: string) => boolean) => void;
};

/**
 * One edit, planned: the node it is to, what to do to that node, and how to
 * report it. Every write tool is a plan; `editNode` runs one, `batch` runs
 * several against one load and one save.
 *
 * `shared` is for what a level follows rather than owns — frames and
 * animations — and does it to the sprite when a level is named.
 */
export type Plan = {
  node?: string;
  fn: (node: SpriteBody, ctx: Context) => SpriteBody;
  shared?: boolean;
  frame?: number;
  show?: boolean;
  mirror?: Halves[];
  /** Whose decals it is to, in place of the drawing. */
  variant?: string;
  /** Whether a part of it borrows a sprite that none did before. */
  borrows?: boolean;
};

/** A plan applied in memory: the sprite after it, and what to say about it. */
export function applyPlan(
  sprite: SpriteFile,
  file: string,
  plan: Plan,
  resolve: Resolve,
): { sprite: SpriteFile; label: string; lines: string[]; shown?: string } {
  let path = parseNode(plan.node);
  const notes: string[] = [];
  if (plan.shared && levelOf(path) !== null) {
    notes.push(`a level follows the sprite's frames and animations, so this went to the sprite`);
    path = [];
  }
  const label = where(file, path);
  const node = findNode(sprite, file, path);
  const { variant, frame } = plan;
  if (variant !== undefined) checkVariant(node, label, variant);
  const before = drawnOn(node, variant);
  let drawn: Parameters<Context["drew"]> = [[]];
  const made = plan.fn(before, {
    label,
    notes,
    resolve,
    seen: (f) => rowsIn(node, f, variant),
    drew: (...what) => (drawn = what),
  });
  let next = withNode(sprite, path, (n) => putOn(n, made, variant));
  const after = variant === undefined ? made : drawnOn(findNode(next, file, path), variant);
  if (variant !== undefined && frame !== undefined) {
    const off = changed(made.frames[frame], after.frames[frame]).length;
    const inked = drawn[0].filter(([x, y]) => made.frames[frame][y][x] !== TRANSPARENT).length;
    if (off && off === inked)
      fail(`nothing is drawn on ${label} there, and decals go only on what is`);
    if (off)
      notes.push(
        `${off} cell${off === 1 ? " was" : "s were"} where nothing is drawn, and skipped: decals go only on what is`,
      );
  }
  if (plan.mirror && frame !== undefined) {
    next = mirrored(next, file, path, plan.mirror, frame, drawn, notes, variant);
  }
  return {
    sprite: next,
    label: variant === undefined ? label : `${label} in ${variant}`,
    lines: [...summarise(before, after), ...notes],
    shown:
      plan.show && plan.frame !== undefined ? showChange(before, after, plan.frame) : undefined,
  };
}

/** What a plan draws on: the node, or a variant's decals as one. */
const drawnOn = (node: SpriteBody, variant: string | undefined): SpriteBody =>
  variant === undefined ? node : decalsOf(node, variant);

/** The node with what was drawn on it, or on its decals. */
const putOn = (node: SpriteBody, drawn: SpriteBody, variant: string | undefined): SpriteBody =>
  variant === undefined ? drawn : withDecals(node, variant, drawn);

/** What was drawn on a node drawn on its other half too; a slice's is on the sprite. */
function mirrored(
  s: SpriteFile,
  file: string,
  path: string[],
  over: Halves[],
  frame: number,
  [cells, onto]: Parameters<Context["drew"]>,
  notes: string[],
  variant: string | undefined,
): SpriteFile {
  const slice = sliceOf(path);
  const whole = slice === null ? path : [];
  const node = findNode(s, file, whole);
  const has = halvesOf(node);
  const no = over.find((halves) => !has.includes(halves));
  if (no) fail(`${where(file, whole)} has no ${no} halves; it has ${has.join(", ") || "none"}`);
  const seen = ({ slice: n, x, y }: { slice: number; x: number; y: number }, ch: string) =>
    variant === undefined ? ch : rowsIn(n ? node.slices![n - 1] : node, frame, variant)[y][x];
  const { body, changed } = mirrorCells(
    drawnOn(node, variant),
    over,
    frame,
    cells.map(([x, y]) => ({ slice: slice ?? 0, x, y })),
    onto && ((at, ch) => onto(seen(at, ch))),
  );
  const on = [...new Set(changed.map((c) => c.slice))].filter((n) => n !== (slice ?? 0));
  notes.push(
    `mirrored: ${changed.length} cells` +
      (on.length ? `, on ${on.map((n) => (n ? `#${n}` : "its own grid")).join(" and ")}` : ""),
  );
  return changed.length ? withNode(s, whole, (n) => putOn(n, body, variant)) : s;
}

/**
 * Every write: load, check the version, apply the plan, save through core's
 * validator and writer. One call, one write — so one undo entry in the editor.
 */
export async function editNode(store: Store, t: Target, plan: Plan): Promise<Result> {
  const loaded = await store.load(t.file);
  checkVersion(loaded.file, t.version, loaded.version);
  const done = applyPlan(loaded.sprite, loaded.file, plan, await store.resolver(loaded));
  const saved = await store.save(loaded.file, loaded.version, done.sprite);
  if (!saved.changed) {
    return say(`${done.label}: nothing changed; version is still ${saved.version}`, ...done.lines);
  }
  return say(
    `${done.label}: version ${loaded.version} → ${saved.version}`,
    ...done.lines,
    done.shown,
  );
}

/** The write tools, by name: what each takes, and the plan it makes — so a
 *  batch takes the same arguments as the tools it is made of. */
export const writes = new Map<
  string,
  { schema: z.ZodType; plan: (args: never) => Plan | Promise<Plan> }
>();

/** Register a write tool: the tool itself, and its entry in `writes`. */
export function registerWrite<S extends z.ZodRawShape>(
  server: McpServer,
  store: Store,
  name: string,
  config: { description: string; inputSchema: S },
  plan: (args: z.infer<z.ZodObject<S>>) => Plan | Promise<Plan>,
) {
  writes.set(name, { schema: z.object(config.inputSchema), plan });
  server.registerTool(
    name,
    config,
    guard(async (a: z.infer<z.ZodObject<S>>) =>
      editNode(store, a as Target, await plan(a)),
    ) as never,
  );
}

/** Which way a part is mirrored as it is placed. */
const FLIPS = ["", "h", "v", "d", "hv", "hd", "vd", "hvd"] as const satisfies (Flip | "")[];
export const flip = z
  .enum(FLIPS)
  .describe('Mirrored: h left for right, v top for bottom, d front for back; "" as it is drawn');

/** Where a part is on its parent, and on which slice of it where that is not its grid. */
export const at = (p: { x: number; y: number; z?: number }): string =>
  `${p.x},${p.y}${p.z ? ` on slice ${p.z}` : ""}`;

/** What an edit did to a node, a line per kind of change. */
export function summarise(a: SpriteBody, b: SpriteBody): string[] {
  const out: string[] = [];
  if (a.w !== b.w || a.h !== b.h) out.push(`size ${a.w}×${a.h} → ${b.w}×${b.h}`);
  if (a.frames.length !== b.frames.length) {
    out.push(`frames ${a.frames.length} → ${b.frames.length}`);
  } else if (a.w === b.w && a.h === b.h) {
    const per = a.frames
      .map((f, i) => [i, changed(f, b.frames[i]).length] as const)
      .filter(([, n]) => n);
    if (per.length)
      out.push(`cells changed: ${per.map(([i, n]) => `${n} on frame ${i}`).join(", ")}`);
  }
  const keys = (p: Record<string, string>) => Object.keys(p);
  const gained = keys(b.palette).filter((c) => !(c in a.palette));
  const lost = keys(a.palette).filter((c) => !(c in b.palette));
  const recoloured = keys(b.palette).filter((c) => c in a.palette && a.palette[c] !== b.palette[c]);
  if (gained.length)
    out.push(`palette gained ${gained.map((c) => `${c} ${b.palette[c]}`).join(", ")}`);
  if (lost.length) out.push(`palette lost ${lost.join(" ")}`);
  if (recoloured.length) {
    out.push(
      `recoloured ${recoloured.map((c) => `${c} ${a.palette[c]} → ${b.palette[c]}`).join(", ")}`,
    );
  }
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  if (!same(a.variants, b.variants))
    out.push(`variants: ${Object.keys(b.variants ?? {}).join(", ") || "none"}`);
  const decals = (n: SpriteBody) =>
    decalNames(n).map((name) => `${decalCount(n, name)} cells in ${name}`);
  if (!same(decals(a), decals(b))) out.push(`decals: ${decals(b).join(", ") || "none"}`);
  if (!same(a.animations, b.animations)) {
    const list = Object.entries(b.animations ?? {}).map(([n, f]) => `${n} [${f.join(" ")}]`);
    out.push(`animations: ${list.join(", ") || "none"}`);
  }
  if (
    !same(
      a.levels?.map((l) => l.name),
      b.levels?.map((l) => l.name),
    )
  ) {
    out.push(
      `levels: ${(b.levels ?? []).map((l) => `@${l.name} ${l.w}×${l.h}`).join(", ") || "none"}`,
    );
  }
  for (const p of b.parts ?? []) {
    const q = a.parts?.find((x) => x.name === p.name);
    if (!q) continue;
    if (q.x !== p.x || q.y !== p.y || (q.z ?? 0) !== (p.z ?? 0))
      out.push(`${p.name} moved to ${at(p)}`);
    if (q.flip !== p.flip) out.push(`${p.name} ${p.flip ? `flip ${p.flip}` : "as it is drawn"}`);
  }
  const order = (n: SpriteBody) => drawOrder(n).map((p) => p?.name ?? "(its own grid)");
  if (a.parts?.length && b.parts?.length && !same(order(a), order(b)))
    out.push(`drawn: ${order(b).join(", ")}`);
  return out;
}

/** The changed cells of one frame and a cell around them, ruled. */
function showChange(a: SpriteBody, b: SpriteBody, frame: number): string | undefined {
  const after = b.frames[frame];
  if (!after) return undefined;
  const cells = a.w === b.w && a.h === b.h ? changed(a.frames[frame] ?? [], after) : [];
  if (!cells.length) return `frame ${frame} now:\n${ruled(after)}`;
  const xs = cells.map(([x]) => x);
  const ys = cells.map(([, y]) => y);
  const x0 = Math.max(0, Math.min(...xs) - 1);
  const y0 = Math.max(0, Math.min(...ys) - 1);
  const x1 = Math.min(b.w - 1, Math.max(...xs) + 1);
  const y1 = Math.min(b.h - 1, Math.max(...ys) + 1);
  const rows = after.slice(y0, y1 + 1).map((r) => r.slice(x0, x1 + 1));
  return `frame ${frame}, x ${x0}–${x1}, y ${y0}–${y1}:\n${ruled(rows, x0, y0)}`;
}
