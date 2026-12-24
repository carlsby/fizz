import { create } from "zustand";
import { persist } from "zustand/middleware";
import { sqliteStorage } from "@/lib/storage";

export type ThemeMode = "system" | "light" | "dark";
export type ShortcutAction =
  | "palette"
  | "toggleSidebar"
  | "toggleTerminal"
  | "newTerminal"
  | "fullTerminal"
  | "closeTab"
  | "nextTab"
  | "prevTab"
  | "settings"
  | "home"
  | "reopenTab";

export const SHORTCUT_LABELS: Record<ShortcutAction, string> = {
  palette: "Open command palette",
  toggleSidebar: "Toggle sidebar",
  toggleTerminal: "Toggle terminal panel",
  newTerminal: "New terminal session",
  fullTerminal: "Full-screen terminal",
  closeTab: "Close tab",
  nextTab: "Next tab",
  prevTab: "Previous tab",
  settings: "Open settings",
  home: "Go to home",
  reopenTab: "Reopen closed tab",
};

export const DEFAULT_SHORTCUTS: Record<ShortcutAction, string> = {
  palette: "Ctrl+K",
  toggleSidebar: "Ctrl+B",
  toggleTerminal: "Ctrl+`",
  newTerminal: "Ctrl+Ö",
  fullTerminal: "F11",
  closeTab: "Ctrl+W",
  nextTab: "Ctrl+Tab",
  prevTab: "Ctrl+Shift+Tab",
  settings: "Ctrl+,",
  home: "Ctrl+Shift+H",
  reopenTab: "Ctrl+Shift+T",
};

export const ACCENTS = [
  { id: "teal", name: "Bloop teal", light: "#0e8a80", dark: "#3fd0c0" },
  { id: "indigo", name: "Indigo", light: "#4856aa", dark: "#a8b4ff" },
  { id: "blue", name: "Blue", light: "#2563c9", dark: "#7aa7ff" },
  { id: "violet", name: "Violet", light: "#7246c2", dark: "#b99cff" },
  { id: "rose", name: "Rose", light: "#b23a64", dark: "#ff8fb4" },
  { id: "orange", name: "Orange", light: "#c25b12", dark: "#ffa45c" },
  { id: "green", name: "Green", light: "#2f7d3f", dark: "#6fd98a" },
  { id: "graphite", name: "Graphite", light: "#3a3a3a", dark: "#d4d4d4" },
] as const;

const SEGOE_UI = {
  name: "Segoe UI (Windows)",
  css: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif',
};
const JETBRAINS_MONO = {
  name: "JetBrains Mono",
  css: '"JetBrains Mono Variable", Consolas, monospace',
};
const CASCADIA_CODE = {
  name: "Cascadia Code",
  css: '"Cascadia Code", "Cascadia Mono", Consolas, monospace',
};

export const UI_FONTS = [
  SEGOE_UI,
  { name: "Inter", css: '"Inter Variable", system-ui, sans-serif' },
];

export const MONO_FONTS = [
  JETBRAINS_MONO,
  { name: "Fira Code", css: '"Fira Code Variable", Consolas, monospace' },
  { name: "IBM Plex Mono", css: '"IBM Plex Mono", Consolas, monospace' },
  CASCADIA_CODE,
  { name: "Consolas", css: "Consolas, monospace" },
];

export interface Settings {
  theme: ThemeMode;
  accent: string; // preset id or "#rrggbb"
  uiFont: string;
  uiScale: number;
  /** "system" follows the Windows display language. */
  language: "system" | "en" | "sv";
  editorFont: string;
  editorFontSize: number;
  editorWordWrap: boolean;
  editorMinimap: boolean;
  editorLigatures: boolean;
  terminalFont: string;
  terminalFontSize: number;
  terminalCursorBlink: boolean;
  /** Terminal profile key for new terminals ("" = PowerShell 7 if installed, else Windows PowerShell). */
  defaultTerminal: string;
  /** Use the font Windows Terminal uses, so oh-my-posh/starship glyphs render. */
  terminalMatchWindowsFont: boolean;
  dnsResolver: string;
  dnsCustomServer: string;
  dnsTimeoutMs: number;
  shortcuts: Record<ShortcutAction, string>;
  hiddenTools: string[];
  sidebarShowFavorites: boolean;
  startup: "restore" | "home" | "tool";
  startupTool: string;
  historyEnabled: boolean;
  historyLimit: number;
  reduceMotion: boolean;
  /** Nicknames for devices found by Network Devices, keyed by MAC (or IP when there is no MAC). */
  deviceNames: Record<string, string>;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  accent: "teal",
  uiFont: SEGOE_UI.css,
  uiScale: 1,
  language: "system",
  editorFont: JETBRAINS_MONO.css,
  editorFontSize: 13,
  editorWordWrap: false,
  editorMinimap: false,
  editorLigatures: true,
  terminalFont: CASCADIA_CODE.css,
  terminalFontSize: 13,
  terminalCursorBlink: true,
  defaultTerminal: "",
  terminalMatchWindowsFont: true,
  dnsResolver: "system",
  dnsCustomServer: "",
  dnsTimeoutMs: 5000,
  shortcuts: DEFAULT_SHORTCUTS,
  hiddenTools: [],
  sidebarShowFavorites: true,
  startup: "restore",
  startupTool: "dns",
  historyEnabled: true,
  historyLimit: 300,
  reduceMotion: false,
  deviceNames: {},
};

interface SettingsStore extends Settings {
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  patch: (p: Partial<Settings>) => void;
  reset: () => void;
}

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      set: (key, value) => set({ [key]: value } as Partial<Settings>),
      patch: (p) => set(p),
      reset: () => set(DEFAULT_SETTINGS),
    }),
    {
      name: "bloop.settings",
      version: 3,
      // v2: Lexend, Manrope and Outfit were removed; move those users to the default font.
      // v3: new terminal moved from Ctrl+Shift+` to Ctrl+Ö.
      migrate: (persisted, version) => {
        const p = (persisted ?? {}) as Partial<Settings>;
        if (version < 2 && p.uiFont && !UI_FONTS.some((f) => f.css === p.uiFont))
          p.uiFont = SEGOE_UI.css;
        if (version < 3 && p.shortcuts?.newTerminal === "Ctrl+Shift+`")
          p.shortcuts = { ...p.shortcuts, newTerminal: "Ctrl+Ö" };
        return p as Settings;
      },
      storage: sqliteStorage(),
      skipHydration: true,
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Settings>;
        return { ...current, ...p, shortcuts: { ...DEFAULT_SHORTCUTS, ...(p.shortcuts ?? {}) } };
      },
    },
  ),
);

export function accentColors(accent: string) {
  const preset = ACCENTS.find((a) => a.id === accent);
  if (preset) return { light: preset.light, dark: preset.dark };
  const hex = /^#[0-9a-f]{6}$/i.test(accent) ? accent : ACCENTS[0].light;
  return { light: hex, dark: hex };
}
