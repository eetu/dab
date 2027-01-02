import type { Tool } from "./editor.svelte";

// The pointer over the canvas shows the tool in hand, so what a press would do is seen before it. The
// pictures are the tool rail's icons, outlined twice, dark and light, to show on any art.

/** An icon of 24×24 as a pointer with its tip at `x`, `y`. */
function pointer(d: string, x: number, y: number): string {
  const size = 22;
  const path = (width: number, line: string) =>
    `<path d="${d}" fill="#fff" stroke="${line}" stroke-width="${width}"/>`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-1 -1 26 26"` +
    ` stroke-linecap="round" stroke-linejoin="round">${path(4, "#fff")}${path(1.75, "#000")}</svg>`;
  const at = (n: number) => Math.round(((n + 1) * size) / 26);
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${at(x)} ${at(y)}, crosshair`;
}

/** The tools that have a picture of their own. The rest have a crosshair: they begin at a cell. */
export const POINTERS: Partial<Record<Tool, string>> = {
  pencil: pointer(
    "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z M15 5l4 4",
    2,
    22,
  ),
  eraser: pointer(
    "M12.834 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21 M5.082 11.09l8.828 8.828",
    5,
    19,
  ),
  fill: pointer(
    "M8.5 4.5l2.148-2.148a1.205 1.205 0 0 1 1.704 0l7.296 7.296a1.205 1.205 0 0 1 0 1.704l-7.592 7.592a3.615 3.615 0 0 1-5.112 0l-3.888-3.888a3.615 3.615 0 0 1 0-5.112L5.67 7.33 M11 7L6 2 M18.992 12H2.041 M21.145 18.38A3.34 3.34 0 0 1 20 16.5a3.3 3.3 0 0 1-1.145 1.88c-.575.46-.855 1.02-.855 1.595A2 2 0 0 0 20 22a2 2 0 0 0 2-2.025c0-.58-.285-1.13-.855-1.595",
    20,
    22,
  ),
  picker: pointer(
    "M12 9l-8.414 8.414A2 2 0 0 0 3 18.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 3.828 21h1.344a2 2 0 0 0 1.414-.586L15 12z M18 9l.4.4a1 1 0 1 1-3 3l-3.8-3.8a1 1 0 1 1 3-3l.4.4 3.4-3.4a1 1 0 1 1 3 3z",
    2,
    22,
  ),
};
