/** Settings sections, shared with the command palette so a search can jump straight to one. */
export const SECTIONS = [
  "Appearance",
  "Language",
  "Editor",
  "Terminal",
  "DNS",
  "Keyboard shortcuts",
  "Sidebar",
  "Startup",
  "History & data",
  "About",
] as const;
export type SettingsSection = (typeof SECTIONS)[number];

/** Extra search words per section, in both languages. */
export const SECTION_KEYWORDS: Partial<Record<SettingsSection, string>> = {
  Appearance: "theme dark light accent font scale tema mörkt ljust färg typsnitt",
  Language: "language languages språk svenska swedish english engelska",
  Editor: "editor font minimap word wrap ligatures redigerare",
  Terminal: "terminal shell powershell wsl font skal",
  DNS: "dns resolver timeout",
  "Keyboard shortcuts": "keyboard shortcuts keys hotkeys kortkommandon tangenter",
  Sidebar: "sidebar favorites sidopanel favoriter",
  Startup: "startup restore tabs start uppstart",
  "History & data": "history data export import reset historik",
  About: "about version privacy om integritet",
};
