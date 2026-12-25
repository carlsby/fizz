import { create } from "zustand";
import { persist } from "zustand/middleware";
import { sqliteStorage } from "@fizz/hooks";
import { JETBRAINS_MONO, SEGOE_UI } from "@fizz/theme";
import type { KeepFor } from "@/lib/ipc";
import type { LanguageSetting } from "@/i18n";

export type ThemeMode = "system" | "light" | "dark";

export interface Settings {
  theme: ThemeMode;
  language: LanguageSetting;
  /** Font stacks from @fizz/theme's lists. */
  uiFont: string;
  /** The font for paths and file names. */
  monoFont: string;
  uiScale: number;
  /** How long quarantined items are kept. */
  keep: KeepFor;
  /** Whether the Developer view is shown. Off by default: most people need only Clean. */
  showDeveloper: boolean;
  /** Whether the Games view is shown. Off by default, like Developer. */
  showGames: boolean;
  /** Look for a new version on GitHub at start-up and every six hours. */
  checkUpdates: boolean;
  /** Parts of the Games view the user has hidden: "installed-games" or a cleaner id. */
  hiddenGameParts: string[];
  /** Folders to look for projects in. Empty means the user profile. */
  projectRoots: string[];
  /** Per cleaner: whether it skips quarantine. Missing means the cleaner's default. */
  skipQuarantine: Record<string, boolean>;
  set: <K extends keyof Omit<Settings, "set">>(key: K, value: Settings[K]) => void;
}

export const DEFAULT_KEEP: KeepFor = { kind: "days", days: 7 };

export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      theme: "system",
      language: "system",
      uiFont: SEGOE_UI.css,
      monoFont: JETBRAINS_MONO.css,
      uiScale: 1,
      keep: DEFAULT_KEEP,
      showDeveloper: false,
      showGames: false,
      checkUpdates: true,
      hiddenGameParts: [],
      projectRoots: [],
      skipQuarantine: {},
      set: (key, value) => set({ [key]: value }),
    }),
    { name: "ploof.settings", storage: sqliteStorage(), skipHydration: true },
  ),
);
