// Light, dark, or follow the system — the family's data-theme switch.
//
// Dark is the token default (`:root` in halo.css) and light is the override, so
// applying a theme is one attribute on <html>. "auto" resolves against
// prefers-color-scheme and keeps listening: an OS that turns dark at sunset
// takes the editor with it, which is the whole meaning of auto.
//
// The backdrop, what a sprite is seen against, has the same three choices, and its "auto" is the
// theme: art may be made for the other one, so it can be told apart from it.
//
// index.html applies the same rule inline before first paint, so a light-mode
// reload does not flash dark while the app boots.
import { recallPrefs, rememberPrefs } from "./persist";

export type Theme = "auto" | "dark" | "light";

export const THEMES: { id: Theme; label: string; hint: string }[] = [
  { id: "auto", label: "Auto", hint: "Follow the system" },
  { id: "dark", label: "Dark", hint: "Always dark" },
  { id: "light", label: "Light", hint: "Always light" },
];

export const BACKDROPS: { id: Theme; label: string; hint: string }[] = [
  { id: "auto", label: "Auto", hint: "Dark or light, as the editor is" },
  { id: "dark", label: "Dark", hint: "Always dark" },
  { id: "light", label: "Light", hint: "Always light" },
];

const known = (t?: string): Theme => (t === "dark" || t === "light" ? t : "auto");
const prefs = recallPrefs();
export const theme = $state({
  choice: known(prefs.theme),
});
/** `now`: which of the two is behind the art. */
export const backdrop = $state({ choice: known(prefs.backdrop), now: "dark" as "dark" | "light" });

export function setTheme(choice: Theme) {
  theme.choice = choice;
  rememberPrefs({ theme: choice });
  apply();
}

export function setBackdrop(choice: Theme) {
  backdrop.choice = choice;
  rememberPrefs({ backdrop: choice });
  apply();
}

const system = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";

function apply() {
  const resolved = theme.choice === "auto" ? system() : theme.choice;
  document.documentElement.dataset.theme = resolved;
  backdrop.now = backdrop.choice === "auto" ? resolved : backdrop.choice;
  document.documentElement.dataset.backdrop = backdrop.now;
}

/** Wire the system listener once, from App. Returns the teardown. */
export function watchTheme(): () => void {
  apply();
  const mq = matchMedia("(prefers-color-scheme: light)");
  const onchange = () => {
    if (theme.choice === "auto") apply();
  };
  mq.addEventListener("change", onchange);
  return () => mq.removeEventListener("change", onchange);
}
