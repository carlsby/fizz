import { useSettings } from "@/stores/settings";

const media = window.matchMedia("(prefers-color-scheme: dark)");

export function isDark() {
  const theme = useSettings.getState().theme;
  return theme === "dark" || (theme === "system" && media.matches);
}

export function applyTheme() {
  document.documentElement.dataset.theme = isDark() ? "dark" : "light";
}

let installed = false;
export function installThemeListeners() {
  if (installed) return;
  installed = true;
  media.addEventListener("change", applyTheme);
  useSettings.subscribe((s, prev) => {
    if (s.theme !== prev.theme) applyTheme();
  });
}
