// Where a sprite's file is, in a folder of them that may have folders of its own. A path is from the
// top one, with "/" on every machine: `cars/saab.json`.

/** The folder `file` is in: "" for the top one. */
export const folderOf = (file: string): string => file.slice(0, Math.max(0, file.lastIndexOf("/")));

/** The file of the sprite `name` in `folder`. */
export const fileIn = (folder: string, name: string): string =>
  `${folder ? `${folder}/` : ""}${name}.json`;

/** The file that `use` means to a sprite in `folder`: the one beside it, or else the first of
 *  `files` by that name. */
export function usedFile(use: string, folder: string, files: readonly string[]): string | null {
  const beside = fileIn(folder, use);
  if (files.includes(beside)) return beside;
  return files.find((f) => f === fileIn(folderOf(f), use)) ?? null;
}
