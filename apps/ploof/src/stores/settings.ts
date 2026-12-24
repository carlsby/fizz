import { create } from "zustand";
import { persist } from "zustand/middleware";
import { sqliteStorage } from "@fizz/hooks";
import type { KeepFor } from "@/lib/ipc";
import type { LanguageSetting } from "@/i18n";

export type ThemeMode = "system" | "light" | "dark";

export interface Settings {
  theme: ThemeMode;
  language: LanguageSetting;
  /** How long quarantined items are kept. */
  keep: KeepFor;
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
      keep: DEFAULT_KEEP,
      skipQuarantine: {},
      set: (key, value) => set({ [key]: value }),
    }),
    { name: "ploof.settings", storage: sqliteStorage(), skipHydration: true },
  ),
);
