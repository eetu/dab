// Runs before every test. The help dialog opens itself on a first visit —
// right for a person, wrong for a test that is about to drive the keyboard —
// so the suites start as a returning visitor.
//
// And with no document behind them. Every suite shares one origin's storage,
// and the app restores a draft on mount: a test that left its sprite dirty long
// enough for the autosave handed it to the next file, whose mount then put it
// back over the sprite that test had just loaded.
//
// And with every setting at its default: a tool or a toggle left on by one file
// would be on in the next, in whatever order they run.
import { beforeEach } from "vitest";

import { newSprite } from "../lib/editor.svelte";

beforeEach(() => {
  // The last test's document goes first: a file still open has its side kept again at the next mount.
  newSprite("untitled", 16, 16);
  for (const key of ["draft", "saved", "file", "sides"].map((k) => `sprite-editor:${k}`)) {
    localStorage.removeItem(key);
  }
  localStorage.setItem("sprite-editor:prefs", JSON.stringify({ seenHelp: true }));
});
