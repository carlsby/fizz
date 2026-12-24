import { contrastText } from "@/lib/utils";
import { accentColors, useSettings } from "@/stores/settings";

const media = window.matchMedia("(prefers-color-scheme: dark)");

export function isDark() {
  const t = useSettings.getState().theme;
  return t === "dark" || (t === "system" && media.matches);
}

/** Applies theme, accent, fonts and scale from settings to the document. */
export function applyTheme() {
  const s = useSettings.getState();
  const dark = isDark();
  const root = document.documentElement;
  root.dataset.theme = dark ? "dark" : "light";
  const { light, dark: darkAccent } = accentColors(s.accent);
  const accent = dark ? darkAccent : light;
  root.style.setProperty("--accent", accent);
  root.style.setProperty("--accent-fg", contrastText(accent));
  root.style.setProperty("--font-ui", s.uiFont);
  root.style.setProperty("--font-mono", s.editorFont);
  root.style.setProperty("--editor-font-size", `${s.editorFontSize}px`);
  root.style.setProperty("zoom", String(s.uiScale));
  root.classList.toggle("reduce-motion", s.reduceMotion);
  window.dispatchEvent(new CustomEvent("bloop:theme"));
}

let installed = false;
export function installThemeListeners() {
  if (installed) return;
  installed = true;
  media.addEventListener("change", applyTheme);
  useSettings.subscribe((s, prev) => {
    if (
      s.theme !== prev.theme ||
      s.accent !== prev.accent ||
      s.uiFont !== prev.uiFont ||
      s.editorFont !== prev.editorFont ||
      s.editorFontSize !== prev.editorFontSize ||
      s.uiScale !== prev.uiScale ||
      s.reduceMotion !== prev.reduceMotion
    )
      applyTheme();
  });
}
