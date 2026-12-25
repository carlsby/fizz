import { useSettings } from "@/stores/settings";

const media = window.matchMedia("(prefers-color-scheme: dark)");

export function isDark() {
  const theme = useSettings.getState().theme;
  return theme === "dark" || (theme === "system" && media.matches);
}

/** Applies the theme, fonts and scale from the settings to the document. */
export function applyTheme() {
  const s = useSettings.getState();
  const root = document.documentElement;
  root.dataset.theme = isDark() ? "dark" : "light";
  root.style.setProperty("--font-ui", s.uiFont);
  root.style.setProperty("--font-mono", s.monoFont);
  root.style.setProperty("zoom", String(s.uiScale));
}

let installed = false;
export function installThemeListeners() {
  if (installed) return;
  installed = true;
  media.addEventListener("change", applyTheme);
  useSettings.subscribe((s, prev) => {
    if (
      s.theme !== prev.theme ||
      s.uiFont !== prev.uiFont ||
      s.monoFont !== prev.monoFont ||
      s.uiScale !== prev.uiScale
    )
      applyTheme();
  });
}
