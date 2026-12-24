/**
 * The fonts the Fizz apps offer. The web fonts are bundled by each app with @fontsource; the
 * others come with Windows. Each entry's `css` is a font-family stack with fallbacks.
 */
export interface Font {
  name: string;
  css: string;
}

export const SEGOE_UI: Font = {
  name: "Segoe UI (Windows)",
  css: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif',
};
export const INTER: Font = { name: "Inter", css: '"Inter Variable", system-ui, sans-serif' };

export const JETBRAINS_MONO: Font = {
  name: "JetBrains Mono",
  css: '"JetBrains Mono Variable", Consolas, monospace',
};
export const FIRA_CODE: Font = {
  name: "Fira Code",
  css: '"Fira Code Variable", Consolas, monospace',
};
export const IBM_PLEX_MONO: Font = {
  name: "IBM Plex Mono",
  css: '"IBM Plex Mono", Consolas, monospace',
};
export const CASCADIA_CODE: Font = {
  name: "Cascadia Code",
  css: '"Cascadia Code", "Cascadia Mono", Consolas, monospace',
};
export const CONSOLAS: Font = { name: "Consolas", css: "Consolas, monospace" };

/** Fonts for the interface. */
export const UI_FONTS: Font[] = [SEGOE_UI, INTER];

/** Monospaced fonts, for code, paths and terminals. */
export const MONO_FONTS: Font[] = [
  JETBRAINS_MONO,
  FIRA_CODE,
  IBM_PLEX_MONO,
  CASCADIA_CODE,
  CONSOLAS,
];

/** Interface zoom levels the apps offer. */
export const UI_SCALES = [0.9, 1, 1.1, 1.25] as const;
