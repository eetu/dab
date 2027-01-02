/** Where a drop puts the one carried from `from` in a list, dropped on `at` or `after` it, with the
 *  carried one counted out of the way: the gap past itself is one place nearer the start. */
export function landing(from: number, at: number, after: boolean): number {
  const gap = at + (after ? 1 : 0);
  return gap > from ? gap - 1 : gap;
}
