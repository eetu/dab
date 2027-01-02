import path from "node:path";

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  addFrame,
  addLevel,
  addLine,
  addPart,
  addSlice,
  allChars,
  blankSprite,
  COLOUR,
  cyclesOf,
  decalCount,
  deriveLevel,
  dropVariantColour,
  duplicateFrame,
  flipBody,
  gridAt,
  isPaletteKey,
  levelOf,
  liftPart,
  MATERIAL,
  moveFrame,
  movePaletteChar,
  moveParts,
  moveSlice,
  orderPart,
  padSprite,
  PALETTE_CHARS,
  pieceIn,
  recutSlices,
  refreshCycles,
  removeColour,
  removeFrame,
  removeLevel,
  removeLine,
  removeParts,
  removeSlice,
  removeVariant,
  renameChar,
  renameLevel,
  renameSlice,
  replaceColour,
  resizeSprite,
  rotateRows,
  setColour,
  setMaterial,
  sliceOf,
  type SpriteBody,
  type SpriteFile,
  stackSlices,
  TRANSPARENT,
  uncuttable,
  withNode,
} from "dab-core";
import { z } from "zod";

import { fail, type Store } from "../store";
import { checkFrame, checkVariant, findNode, ownerOf, parseNode, where } from "../text";
import { arg, flip, guard, type Plan, registerWrite, say } from "./common";

const hex = z.string().describe("#rrggbb, or #rrggbbaa to see through it");

function checkHex(value: string | undefined): string {
  if (value === undefined) fail("this needs `hex`, a #rrggbb or #rrggbbaa colour");
  if (!COLOUR.test(value)) fail(`${value} is not a #rrggbb or #rrggbbaa colour`);
  return value;
}

function need<T>(value: T | undefined, what: string): T {
  if (value === undefined) fail(`this needs \`${what}\``);
  return value;
}

function checkKey(ch: string): void {
  if (!isPaletteKey(ch))
    fail(`${JSON.stringify(ch)} cannot be a palette key: one printable ASCII character, not .`);
}

/** Refuse an edit core declined, with the reason it would have had. */
function changedOr<T>(before: T, after: T, why: string): T {
  if (after === before) fail(why);
  return after;
}

export function registerEdit(server: McpServer, store: Store) {
  server.registerTool(
    "create_sprite",
    {
      description:
        "Start a new sprite file: a blank w × h grid with an optional palette and number of frames. " +
        "The sprite's name is the file's name.",
      inputSchema: {
        file: arg.file,
        w: z.number().int().min(1).max(1024),
        h: z.number().int().min(1).max(1024),
        palette: z.record(z.string(), z.string()).optional().describe('e.g. {"A": "#ff2080"}'),
        frames: z.number().int().min(1).max(256).optional(),
      },
    },
    guard(async (a) => {
      const name = path.posix.basename(a.file).replace(/\.json$/, "");
      let s: SpriteFile = blankSprite(name, a.w, a.h);
      for (const [ch, colour] of Object.entries(a.palette ?? {})) {
        checkKey(ch);
        s = setColour(s, ch, checkHex(colour));
      }
      for (let i = 1; i < (a.frames ?? 1); i++) s = addFrame(s);
      const saved = await store.save(a.file, null, s);
      return say(
        `${saved.file}: created ${a.w}×${a.h}, ${s.frames.length} frame${s.frames.length === 1 ? "" : "s"}; version ${saved.version}`,
      );
    }),
  );

  registerWrite(
    server,
    store,
    "frames",
    {
      description:
        "Add a blank frame after `index` (default: at the end), duplicate, remove or move one. " +
        "Animations are remapped and every level follows, so a level's frames are the sprite's.",
      inputSchema: {
        file: arg.file,
        version: arg.version,
        node: arg.node,
        op: z.enum(["add", "duplicate", "remove", "move"]),
        index: arg.frame.optional(),
        to: arg.frame.optional().describe("move: where the frame ends up"),
      },
    },
    (a) => ({
      node: a.node,
      shared: true,
      fn: (n, { label }) => {
        if (a.index !== undefined) checkFrame(n, label, a.index);
        if (a.op === "add") return addFrame(n, a.index ?? n.frames.length - 1);
        const i = need(a.index, "index");
        if (a.op === "duplicate") return duplicateFrame(n, i);
        if (a.op === "remove") {
          if (n.frames.length === 1) fail(`${label} has one frame, and a node keeps at least one`);
          return removeFrame(n, i);
        }
        const to = need(a.to, "to");
        checkFrame(n, label, to);
        return moveFrame(n, i, to);
      },
    }),
  );

  registerWrite(
    server,
    store,
    "palette",
    {
      description:
        "Edit a node's palette. add: a colour under `ch`, or the next free key. set: recolour `ch` " +
        "(in `variant` if given, which creates it). Either takes several at once as `colours`. remove: drop `ch` and erase its pixels (or just " +
        "the variant's override). With `variant`, add gives that variant a colour of its own for its " +
        "decals, which remove takes with the decals in it; remove without `ch` is the whole variant, " +
        "decals and all. rename: move `ch`'s pixels and colour to key `to`. move: reorder " +
        "`ch` to `index`. replace: draw `ch`'s pixels in `to`, a colour it has or . for none, on every " +
        "frame and slice; `ch` stays in the palette. material: what `ch` is made of, `material` a lowercase word (rubber, " +
        "stainless-steel), empty for nothing in particular. Colour cycles follow every edit.",
      inputSchema: {
        file: arg.file,
        version: arg.version,
        node: arg.node,
        op: z.enum(["add", "set", "remove", "rename", "move", "replace", "material"]),
        ch: z.string().optional(),
        hex: hex.optional(),
        colours: z
          .array(z.object({ hex, ch: z.string().optional() }))
          .min(1)
          .optional()
          .describe("add and set: several colours, in place of `hex` and `ch`"),
        to: z.string().optional().describe("rename: the new key. replace: the key to draw with"),
        material: z.string().optional().describe("material: what `ch` is made of; empty for none"),
        index: z.number().int().min(0).optional().describe("move: the new position"),
        variant: z.string().optional(),
      },
    },
    (a) => ({
      node: a.node,
      fn: (n, { label, notes }) => {
        const known = (c: string | undefined) => {
          const k = need(c, "ch");
          if (!allChars(n).has(k))
            fail(
              `${label} has no colour ${JSON.stringify(k)}; its keys: ${[...allChars(n)].join("") || "(none)"}`,
            );
          return k;
        };
        if (a.colours && (a.hex !== undefined || a.ch !== undefined))
          fail("pass either `colours`, or `hex` and `ch`");
        if (a.colours && a.op !== "add" && a.op !== "set")
          fail(`${a.op} takes one \`ch\`; \`colours\` is for add and set`);
        /** The colours given to add and set. */
        const colours = ["add", "set"].includes(a.op)
          ? (a.colours ?? [a]).map(({ hex, ch }) => ({ hex: checkHex(hex), ch }))
          : [];
        /** A colour the palette has, or `variant` has for its own. */
        const inPalette = (c: string | undefined, variant?: string) => {
          const k = known(c);
          const owner = ownerOf(n, k);
          if (owner && !(variant && k in (n.variants?.[variant] ?? {})))
            fail(`${k} is a colour of ${owner} alone, not in ${label}'s palette`);
          return k;
        };
        if (a.op === "add") {
          const own = a.variant === undefined ? undefined : n.variants?.[a.variant];
          if (own) checkVariant(n, label, a.variant!);
          const taken = allChars(n);
          const given = colours.flatMap(({ ch }) => ch ?? []);
          const twice = given.find((ch, i) => given.indexOf(ch) !== i);
          if (twice) fail(`${twice} is given to two of the colours`);
          for (const ch of given) {
            checkKey(ch);
            const owner = ownerOf(n, ch);
            if (ch in (own ?? {}))
              fail(`${label} already has ${ch}; use op set to recolour it in ${a.variant}`);
            if (ch in n.palette)
              fail(`${label} already has ${ch} (${n.palette[ch]}); use op set to recolour it`);
            if (owner && a.variant === undefined)
              fail(`${ch} is a colour of ${owner} alone; take another key`);
            taken.add(ch);
          }
          const added = colours.map(({ ch, hex }) => {
            const key =
              ch ??
              [...PALETTE_CHARS].find((c) => !taken.has(c)) ??
              fail(`${label}'s palette has every key in use`);
            taken.add(key);
            return [key, hex] as const;
          });
          const keys = added.map(([key]) => key);
          const alone = a.variant === undefined ? "" : `, in ${a.variant} alone`;
          if (a.colours)
            notes.push(`the new colours' keys, in their order: ${keys.join(" ")}${alone}`);
          else if (a.ch === undefined) notes.push(`the new colour's key is ${keys[0]}${alone}`);
          const more = Object.fromEntries(added);
          return a.variant === undefined
            ? { ...n, palette: { ...n.palette, ...more } }
            : { ...n, variants: { ...n.variants, [a.variant]: { ...own, ...more } } };
        }
        if (a.op === "set") {
          const set = Object.fromEntries(
            colours.map(({ ch, hex }) => [inPalette(ch, a.variant), hex]),
          );
          if (!a.variant) return refreshCycles({ ...n, palette: { ...n.palette, ...set } });
          const variants = { ...n.variants, [a.variant]: { ...n.variants?.[a.variant], ...set } };
          return { ...n, variants };
        }
        if (a.op === "remove" && a.variant !== undefined) {
          const { variant } = a;
          if (a.ch === undefined) {
            checkVariant(n, label, variant);
            return removeVariant(n, variant);
          }
          const k = known(a.ch);
          if (!(k in (n.variants?.[variant] ?? {})))
            fail(`variant ${variant} of ${label} does not recolour ${k}`);
          const next = dropVariantColour(n, variant, k);
          const empty = !Object.keys(next.variants![variant]).length && !decalCount(next, variant);
          return empty ? removeVariant(next, variant) : next;
        }
        if (a.op === "remove") return refreshCycles(removeColour(n, inPalette(a.ch)), cyclesOf(n));
        if (a.op === "rename") {
          const k = known(a.ch);
          const to = need(a.to, "to");
          checkKey(to);
          if (allChars(n).has(to)) fail(`${label} already has ${to}; rename it away first`);
          return renameChar(n, k, to);
        }
        if (a.op === "replace") {
          const k = known(a.ch);
          const to = need(a.to, "to");
          return changedOr(
            n,
            replaceColour(n, k, to === TRANSPARENT ? to : inPalette(to)),
            k === to ? `${k} is the same colour` : `${label} has no ${k} drawn`,
          );
        }
        if (a.op === "material") {
          const k = known(a.ch);
          const name = need(a.material, "material").trim() || null;
          if (name !== null && !MATERIAL.test(name))
            fail(
              `${JSON.stringify(name)} cannot be a material: a lowercase word, hyphens between words`,
            );
          return setMaterial(n, k, name);
        }
        return movePaletteChar(n, inPalette(a.ch), need(a.index, "index"));
      },
    }),
  );

  registerWrite(
    server,
    store,
    "animation",
    {
      description:
        "Set an animation's run of frame indices (creating it), rename it, or remove it. A run may " +
        "repeat a frame — that is a hold. A level plays the sprite's animations.",
      inputSchema: {
        file: arg.file,
        version: arg.version,
        node: arg.node,
        name: z.string().min(1),
        frames: z.array(arg.frame).min(1).optional(),
        rename: z.string().min(1).optional(),
        remove: z.boolean().optional(),
      },
    },
    (a) => ({
      node: a.node,
      shared: true,
      fn: (n, { label }) => {
        const ops = [a.frames, a.rename, a.remove].filter((x) => x !== undefined).length;
        if (ops !== 1) fail("pass exactly one of `frames`, `rename` or `remove`");
        const animations = { ...n.animations };
        if (a.frames) {
          for (const f of a.frames) checkFrame(n, label, f);
          animations[a.name] = a.frames;
        } else {
          if (!(a.name in animations)) {
            fail(
              `${label} has no animation ${a.name}; it has: ${Object.keys(animations).join(", ") || "none"}`,
            );
          }
          if (a.rename) {
            if (a.rename in animations) fail(`${label} already has an animation ${a.rename}`);
            const renamed = Object.entries(animations).map(([k, v]) => [
              k === a.name ? a.rename! : k,
              v,
            ]);
            return { ...n, animations: Object.fromEntries(renamed) };
          }
          delete animations[a.name];
        }
        return { ...n, animations: Object.keys(animations).length ? animations : undefined };
      },
    }),
  );

  registerWrite(
    server,
    store,
    "level",
    {
      description:
        "Levels are the subject at other sizes, in step with the sprite. derive: a new level " +
        '`name` at w × h, scaled from the sprite (or from the level `from`, e.g. "@far") as a ' +
        'start to draw over. remove, or rename to `to`. Draw on one as node "@name".',
      inputSchema: {
        file: arg.file,
        version: arg.version,
        op: z.enum(["derive", "remove", "rename"]),
        name: z.string().min(1),
        w: z.number().int().min(1).optional(),
        h: z.number().int().min(1).optional(),
        from: z.string().optional(),
        to: z.string().optional(),
      },
    },
    (a) => ({
      fn: (s, { label }) => {
        const names = (s.levels ?? []).map((l) => `@${l.name}`).join(", ") || "none";
        if (a.op === "derive") {
          const fromPath = parseNode(a.from);
          if (fromPath.length && levelOf(fromPath) === null)
            fail('`from` is the sprite (omit it) or a level, like "@far"');
          const source = findNode(s, label, fromPath);
          const level = deriveLevel(source, a.name, need(a.w, "w"), need(a.h, "h"));
          return changedOr(
            s,
            addLevel(s, level),
            `${label} cannot take a level named ${a.name}: the name is taken or has a /; its levels: ${names}`,
          );
        }
        if (a.op === "remove")
          return changedOr(
            s,
            removeLevel(s, a.name),
            `${label} has no level ${a.name}; its levels: ${names}`,
          );
        const to = need(a.to, "to");
        return changedOr(
          s,
          renameLevel(s, a.name, to),
          `cannot rename level ${a.name} to ${to}: no such level, or the new name is taken or has a /; levels: ${names}`,
        );
      },
    }),
  );

  registerWrite(
    server,
    store,
    "slice",
    {
      description:
        "Slices are the subject in depth, for a model, in the sprite's palette and frames. They go " +
        "a voxel each from its own grid: back (the grid the front), down (the grid the top, its " +
        "first row the back) or left (the grid the side seen from the right, its first column the " +
        "front). recut: the same voxels cut to go `stack`, which changes every row of the file: for " +
        "when most of what is to be drawn lies flat on another side. The person draws on any side " +
        "whichever way it is cut. " +
        "stack: the slices as drawn go `stack` instead, which turns the thing. The rest count the " +
        "slices from 0, the sprite's own grid. add: a copy of slice `after` (the last unless given; " +
        "-1 to go before the grid) next after it, to draw over, or `blank`. move slice `n` to `to`, " +
        "the parts on it with it. remove slice `n`. rename slice `n` to `name`, a label (empty " +
        'takes it off). Draw on one as node "#n", whatever it is called. The editor calls them ' +
        "layers.",
      inputSchema: {
        file: arg.file,
        version: arg.version,
        op: z.enum(["add", "move", "remove", "rename", "stack", "recut"]),
        stack: z.enum(["back", "down", "left"]).optional(),
        after: z.number().int().min(-1).optional(),
        blank: z.boolean().optional(),
        n: z.number().int().min(0).optional(),
        to: z.number().int().min(0).optional(),
        name: z.string().optional(),
      },
    },
    (a) => ({
      fn: (s, { label, resolve }) => {
        const count = s.slices?.length ?? 0;
        const none = (n: number) =>
          `${label} has no slice ${n}; ${count ? `its slices: 0–${count}` : "it has its own grid alone, 0"}`;
        if (a.op === "add") {
          const after = a.after ?? count;
          if (after > count) fail(none(after));
          return addSlice(s, after, a.blank);
        }
        if (a.op === "stack") return stackSlices(s, need(a.stack, "stack"));
        if (a.op === "recut") {
          const way = need(a.stack, "stack");
          const why = uncuttable(s, resolve) ?? `its slices go ${way} already`;
          return changedOr(s, recutSlices(s, way, resolve), `cannot recut ${label}: ${why}`);
        }
        const n = need(a.n, "n");
        if (n > count) fail(none(n));
        if (a.op === "remove")
          return changedOr(s, removeSlice(s, n), `slice 0 is the only one of ${label}`);
        if (a.op === "rename") return renameSlice(s, n, need(a.name, "name"));
        const to = need(a.to, "to");
        if (to > count) fail(none(to));
        return moveSlice(s, n, to);
      },
    }),
  );

  registerWrite(
    server,
    store,
    "transform",
    {
      description:
        "resize: the canvas to w × h — crops or pads, never scales; anchor topLeft or center. " +
        "pad: grow (or with negatives crop) by margins on each side. Parts travel with the art. " +
        "add: an empty row or column (`line`) before line `at`, or a copy of line `like`; remove: " +
        "line `at`. Either goes through every frame and slice. " +
        "flip: mirror `frames` (default all) on axis h or v, a sprite's slices with it. turn: " +
        "rotate one `frame` by `degrees` clockwise inside its box; samples above 1 smooth, " +
        "inventing colours as needed.",
      inputSchema: {
        file: arg.file,
        version: arg.version,
        node: arg.node,
        op: z.enum(["resize", "pad", "add", "remove", "flip", "turn"]),
        w: z.number().int().min(1).optional(),
        h: z.number().int().min(1).optional(),
        anchor: z.enum(["topLeft", "center"]).optional(),
        left: z.number().int().optional(),
        top: z.number().int().optional(),
        right: z.number().int().optional(),
        bottom: z.number().int().optional(),
        line: z.enum(["row", "column"]).optional(),
        at: z.number().int().min(0).optional(),
        like: z.number().int().min(0).optional(),
        axis: z.enum(["h", "v"]).optional(),
        frames: z.array(arg.frame).optional(),
        frame: arg.frame.optional(),
        degrees: z.number().optional(),
        samples: z.number().int().min(1).max(8).optional(),
      },
    },
    (a) => ({
      node: a.node,
      fn: (n, { label, notes }): SpriteBody => {
        if (a.op !== "flip" && a.op !== "turn" && sliceOf(parseNode(a.node)) !== null)
          fail("the slices are one size: leave out `node` to change them all");
        if (a.op === "resize") return resizeSprite(n, need(a.w, "w"), need(a.h, "h"), a.anchor);
        if (a.op === "pad")
          return padSprite(n, a.left ?? 0, a.top ?? 0, a.right ?? 0, a.bottom ?? 0);
        if (a.op === "add" || a.op === "remove") {
          const line = need(a.line, "line");
          const at = need(a.at, "at");
          const count = line === "row" ? n.h : n.w;
          const lines = `${label} has ${line}s 0–${count - 1}`;
          if (a.op === "remove")
            return changedOr(n, removeLine(n, line, at), `${lines}, and the only one stays`);
          return changedOr(
            n,
            addLine(n, line, at, a.like),
            `${lines}: \`like\` is one of them, and \`at\` may also be ${count}, to go last`,
          );
        }
        if (a.op === "flip") {
          const axis = need(a.axis, "axis");
          const which = a.frames ?? n.frames.map((_, i) => i);
          for (const f of which) checkFrame(n, label, f);
          if (n.parts?.length)
            notes.push("its parts are placed over it, not drawn into it, so they did not flip");
          return flipBody(n, axis, which);
        }
        const frame = need(a.frame, "frame");
        checkFrame(n, label, frame);
        if (n.parts?.length)
          notes.push("only this node's own grid turned; its parts stay where they are");
        const worn = Object.keys(n.decals ?? {}).filter((v) => n.decals![v][frame]?.length);
        if (worn.length)
          fail(`not turned: ${worn.join(" and ")} has decals on frame ${frame} of ${label}`);
        const r = rotateRows(n.frames[frame], n.palette, need(a.degrees, "degrees"), {
          samples: a.samples,
        });
        const frames = [...n.frames];
        frames[frame] = r.rows;
        return { ...n, palette: r.palette, frames };
      },
    }),
  );

  registerWrite(
    server,
    store,
    "move_part",
    {
      description:
        "Move a part on its parent: by dx/dy, or to x/y. Coordinates are the parent's pixels. In a " +
        "sprite in depth, dz/z is the slice of the parent that the part begins on, 0 the parent's " +
        "own grid; its own slices go on from there. Or mirror it where it is.",
      inputSchema: {
        file: arg.file,
        version: arg.version,
        part: z.string().min(1).describe('The part\'s path, e.g. "doorL" or "doorL/handle"'),
        dx: z.number().int().optional(),
        dy: z.number().int().optional(),
        dz: z.number().int().optional(),
        x: z.number().int().optional(),
        y: z.number().int().optional(),
        z: z.number().int().optional(),
        flip: flip.optional(),
      },
    },
    (a) => ({
      fn: (s, { label }) => {
        const p = parseNode(a.part);
        if (levelOf(p) !== null) fail("a level has no placement to move");
        const parent = findNode(s, label, p.slice(0, -1));
        const name = p[p.length - 1];
        const placed = parent.parts?.find((q) => q.name === name);
        if (!placed) {
          const names = (parent.parts ?? []).map((q) => q.name);
          fail(
            `${where(label, p.slice(0, -1))} has no part ${name}; ${names.length ? `its parts: ${names.join(", ")}` : "it has none"}`,
          );
        }
        const dx = a.x !== undefined ? a.x - placed.x : (a.dx ?? 0);
        const dy = a.y !== undefined ? a.y - placed.y : (a.dy ?? 0);
        const dz = a.z !== undefined ? a.z - (placed.z ?? 0) : (a.dz ?? 0);
        const moved = moveParts(s, [p], dx, dy, dz);
        if (a.flip === undefined) return moved;
        const mirrored = a.flip || undefined;
        return withNode(moved, p.slice(0, -1), (n) => ({
          ...n,
          parts: n.parts!.map((q) => (q.name === name ? { ...q, flip: mirrored } : q)),
        }));
      },
    }),
  );

  registerWrite(
    server,
    store,
    "order_part",
    {
      description:
        "Move a part forward or backward in its parent's draw order: the parts drawn behind " +
        "the parent's own grid, then the grid, then the rest. forward/backward go `steps` " +
        "places (default 1), front/back all the way. The grid is one of the steps, so a part " +
        "stepped past it changes sides — a far leg drawn whole goes behind the body hiding it.",
      inputSchema: {
        file: arg.file,
        version: arg.version,
        part: z.string().min(1).describe('The part\'s path, e.g. "doorL" or "doorL/handle"'),
        to: z.enum(["forward", "backward", "front", "back"]),
        steps: z.number().int().min(1).optional(),
      },
    },
    (a) => ({
      fn: (s, { label }) => {
        const p = parseNode(a.part);
        if (levelOf(p) !== null) fail("a level has no place among parts");
        const parent = findNode(s, label, p.slice(0, -1));
        const name = p[p.length - 1];
        if (!parent.parts?.some((q) => q.name === name)) {
          const names = (parent.parts ?? []).map((q) => q.name);
          fail(
            `${where(label, p.slice(0, -1))} has no part ${name}; ${names.length ? `its parts: ${names.join(", ")}` : "it has none"}`,
          );
        }
        return orderPart(s, p, a.to, a.steps);
      },
    }),
  );

  registerWrite(
    server,
    store,
    "part",
    {
      description:
        "Make or remove parts of the node named. add: a blank w × h grid at x,y with the " +
        "node's palette, or `use` another sprite there, whichever way its slices go. lift: cut what is drawn in the " +
        "rectangle x,y,w,h out of the node into a new part, placed where it was — frame by " +
        "frame, so a piece that moves is taken from wherever it is in each. With `seeds`, take only " +
        "what touches those cells, which leaves a neighbour of the same colour where it is. `chars` takes only " +
        "cells of those characters, `attach` adds cells of others touching the piece (a leg's " +
        "hooves), `keep` leaves them in the node too. The part gets the node's animations. A " +
        "piece that moves on its own (a leg, a door, a hull section that falls) is drawn in " +
        'place with the rest and then lifted. On a slice, node "#n", either makes a part of the ' +
        "sprite that begins on that slice. remove: take away the part the node names.",
      inputSchema: {
        file: arg.file,
        version: arg.version,
        node: arg.node,
        op: z.enum(["add", "lift", "remove"]),
        name: z.string().optional().describe("add and lift: the new part's name"),
        x: z.number().int().optional(),
        y: z.number().int().optional(),
        w: z.number().int().min(1).optional(),
        h: z.number().int().min(1).optional(),
        use: z.string().optional().describe("add: draw this sprite from the folder instead"),
        flip: flip.optional(),
        seeds: z
          .array(
            z.object({ x: z.number().int(), y: z.number().int(), frame: arg.frame.optional() }),
          )
          .min(1)
          .optional()
          .describe(
            "lift: take the piece each of these cells is part of, corners counted as touching; the " +
              "rectangle then only limits it. A frame (default 0) without a seed is followed to from " +
              "the nearest with one, by overlap",
          ),
        chars: z.string().optional().describe("lift: only cells of these characters"),
        attach: z
          .string()
          .optional()
          .describe(
            "lift: and cells of these characters touching the piece, inside the rectangle if there is one — a leg's hooves",
          ),
        keep: z.boolean().optional().describe("lift: leave the cells in the node as well"),
      },
    },
    (a): Plan => {
      const path = parseNode(a.node);
      if (a.op === "remove") {
        if (!path.length || levelOf(path) !== null) fail("`node` names the part to remove");
        // Taking a part away is an edit to the tree above it: planned on the sprite.
        return {
          fn: (s, { label }) => {
            const parent = findNode(s, label, path.slice(0, -1));
            if (!parent.parts?.some((p) => p.name === path.at(-1))) {
              const names = (parent.parts ?? []).map((p) => p.name).join(", ") || "none";
              fail(
                `${where(label, path.slice(0, -1))} has no part ${path.at(-1)}; its parts: ${names}`,
              );
            }
            return removeParts(s, [path]);
          },
        };
      }
      if (levelOf(path) !== null) fail("a level has no parts — add them to the sprite");
      const slice = sliceOf(path);
      const on = slice === null ? path : [];
      return {
        node: on.join("/"),
        borrows: a.op === "add" && a.use !== undefined,
        fn: (n, { label, notes }) => {
          if (slice !== null) findNode(n, label, path);
          if (a.op === "add") {
            const { name, x, y, w, h, use } = a;
            const where = { x, y, z: slice ?? 0, flip: a.flip || undefined };
            const made = addPart(n, { name, ...where, w, h, use });
            notes.push(`the new part is ${[...on, made.name].join("/")}`);
            return made.node;
          }
          const drawn = gridAt(n, slice ?? 0)!;
          const here = where(label, slice === null ? [] : path);
          const sides = [a.x, a.y, a.w, a.h];
          const box = { x: a.x!, y: a.y!, w: a.w!, h: a.h! };
          if (sides.includes(undefined) && (!a.seeds || sides.some((side) => side !== undefined)))
            fail("a lift takes a rectangle, `x`, `y`, `w` and `h`, or `seeds`, or both");
          for (const { x, y, frame = 0 } of a.seeds ?? []) {
            checkFrame(drawn, here, frame);
            const ch = drawn.frames[frame][y]?.[x];
            if (ch === undefined) fail(`seed (${x},${y}) is off ${here}, which is ${n.w}×${n.h}`);
            if (ch === TRANSPARENT || (a.chars && !a.chars.includes(ch)))
              fail(
                `seed (${x},${y}) on frame ${frame} of ${here} is on ${ch === TRANSPARENT ? "nothing" : ch}` +
                  (a.chars
                    ? `, not on ${[...a.chars].join(" or ")}`
                    : ", and a piece is what is drawn"),
              );
          }
          const { cells, lost } = pieceIn(drawn.frames, {
            box: a.x === undefined ? undefined : box,
            chars: a.chars || undefined,
            attach: a.attach,
            seeds: a.seeds,
          });
          const made = liftPart(n, need(a.name, "name"), (f) => cells[f], {
            cut: !a.keep,
            slice: slice ?? 0,
          });
          if (!made)
            fail(`nothing is drawn there in ${here} to lift${a.chars ? ` in ${a.chars}` : ""}`);
          notes.push(`the new part is ${[...on, made.name].join("/")}`);
          if (a.seeds)
            notes.push(`cells taken, frame by frame: ${cells.map((of) => of.length).join(" ")}`);
          if (lost.length)
            notes.push(
              `some of it was not found on frame ${lost.join(", ")}, clear of where it was: lift it ` +
                `with a seed there too`,
            );
          return made.node;
        },
      };
    },
  );
}
