import { orderDecals } from "./decals.ts";
import { blankFrame, type Level, sliceBody, type SpriteBody } from "./format.ts";
import { patch } from "./patch.ts";

/**
 * Move every animation's indices through the same permutation the frames just went
 * through. Returning null from `move` drops that entry, and an animation that empties
 * is dropped with it.
 *
 * Not optional: an animation left pointing past the end of a shortened strip is a file
 * that fails validation the next time it is opened, which is the same worse
 * surprise `removeColour` avoids by erasing the pixels it orphans.
 */
function remapAnimations(
  animations: Record<string, number[]> | undefined,
  move: (i: number) => number | null,
): Record<string, number[]> | undefined {
  if (!animations) return undefined;
  const out: Record<string, number[]> = {};
  for (const [name, list] of Object.entries(animations)) {
    const next = list.map(move).filter((i): i is number => i !== null);
    if (next.length) out[name] = next;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Carry a frame operation to every level and every slice. A level is the same
 * subject at another size and a slice the same subject further back, and a frame
 * added to one strip and not the other is a consumer reading past the end of it —
 * so this is not optional either. A slice is carried as the body it is drawn as,
 * and keeps only its new frames and the decals on them.
 */
const inStep = <T extends SpriteBody>(s: T, next: T, op: (level: Level) => Level): T => {
  const levels = s.levels ? { levels: s.levels.map(op) } : {};
  const slices = s.slices
    ? {
        slices: s.slices.map((l, i) => {
          const body = sliceBody(s, i + 1) as SpriteBody;
          const { frames, decals } = op({ ...body, name: "" });
          return { ...(l.name && { name: l.name }), frames, ...(decals && { decals }) };
        }),
      }
    : {};
  return s.levels || s.slices ? patch(next, { ...levels, ...slices }) : next;
};

/** The order frames come to with `more` put in at `at`. */
const added = (s: SpriteBody, at: number, more: readonly (number | null)[]) => {
  const all = s.frames.map((_, i) => i);
  return [...all.slice(0, at), ...more, ...all.slice(at)];
};

export function addFrame<T extends SpriteBody>(s: T, after = s.frames.length - 1): T {
  const at = after + 1;
  return inStep(
    s,
    patch(orderDecals(s, added(s, at, [null])), {
      frames: [...s.frames.slice(0, at), blankFrame(s.w, s.h), ...s.frames.slice(at)],
      // A blank frame joins no animation: it is not part of any animation until asked.
      animations: remapAnimations(s.animations, (i) => (i >= at ? i + 1 : i)),
    }),
    (l) => addFrame(l, after),
  );
}

/**
 * Put a run of ready-made frames in after `after`, as one operation.
 *
 * What a generated turn lands through: the frames arrive together, so the
 * animations that pointed past the insertion shift once rather than once per
 * frame. The new frames join no animation here — naming them is the caller's,
 * and the whole point of generating a run is usually that it gets a name. They
 * have no decals but where they are copies, of frame `of`.
 */
export function insertFrames<T extends SpriteBody>(
  s: T,
  after: number,
  frames: string[][],
  of: number | null = null,
): T {
  if (!frames.length) return s;
  const at = Math.max(0, Math.min(s.frames.length, after + 1));
  // A level gets copies of its own frame where the run starts: the generated
  // frames are this size's art, and the copies are the start of the others'.
  return inStep(
    s,
    patch(
      orderDecals(
        s,
        added(
          s,
          at,
          frames.map(() => of),
        ),
      ),
      {
        frames: [...s.frames.slice(0, at), ...frames.map((f) => [...f]), ...s.frames.slice(at)],
        animations: remapAnimations(s.animations, (i) => (i >= at ? i + frames.length : i)),
      },
    ),
    (l) => {
      const from = Math.max(0, Math.min(at - 1, l.frames.length - 1));
      return insertFrames(
        l,
        after,
        frames.map(() => l.frames[from]),
        from,
      );
    },
  );
}

export function duplicateFrame<T extends SpriteBody>(s: T, index: number): T {
  return inStep(
    s,
    patch(orderDecals(s, added(s, index + 1, [index])), {
      frames: [...s.frames.slice(0, index + 1), [...s.frames[index]], ...s.frames.slice(index + 1)],
      // The copy joins no animation either — a duplicate is a starting point, and an animation
      // that silently doubled a frame would be a hold nobody asked for.
      animations: remapAnimations(s.animations, (i) => (i > index ? i + 1 : i)),
    }),
    (l) => duplicateFrame(l, index),
  );
}

export function removeFrame<T extends SpriteBody>(s: T, index: number): T {
  if (s.frames.length <= 1) return s;
  const left = s.frames.flatMap((_, i) => (i === index ? [] : [i]));
  return inStep(
    s,
    patch(orderDecals(s, left), {
      frames: left.map((i) => s.frames[i]),
      animations: remapAnimations(s.animations, (i) =>
        i === index ? null : i > index ? i - 1 : i,
      ),
    }),
    (l) => removeFrame(l, index),
  );
}

export function moveFrame<T extends SpriteBody>(s: T, from: number, to: number): T {
  if (from === to || from < 0 || to < 0 || from >= s.frames.length || to >= s.frames.length)
    return s;
  const order = s.frames.map((_, i) => i).filter((i) => i !== from);
  order.splice(to, 0, from);
  return inStep(
    s,
    patch(orderDecals(s, order), {
      frames: order.map((i) => s.frames[i]),
      animations: remapAnimations(s.animations, (i) => {
        if (i === from) return to;
        if (from < to) return i > from && i <= to ? i - 1 : i;
        return i >= to && i < from ? i + 1 : i;
      }),
    }),
    (l) => moveFrame(l, from, to),
  );
}
