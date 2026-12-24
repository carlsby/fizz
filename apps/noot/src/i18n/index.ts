/**
 * Noot's translations. The English text is the key, and each other language has a dictionary
 * that maps it to its own text. A missing entry falls back to English, and tests/i18n.test.ts
 * fails when a t("…") call has no Swedish entry.
 *
 *   t("New note")                 → "Ny anteckning"
 *   t("{n} notes", { n: 3 })      → "3 anteckningar"
 *
 * A new language needs a dictionary file and a line in LANGUAGES.
 */
import { useSyncExternalStore } from "react";
import { sv } from "./sv";

/** The languages to choose from. English needs no dictionary: it is the text in the code. */
export const LANGUAGES = [
  { id: "en", name: "English", locale: "en-US", dictionary: null },
  { id: "sv", name: "Svenska", locale: "sv-SE", dictionary: sv },
] as const;

export type Lang = (typeof LANGUAGES)[number]["id"];
/** "system" follows the language Windows shows its menus in. */
export type LanguageSetting = "system" | Lang;

const KEY = "noot-next.language";
const isLang = (value: unknown): value is Lang => LANGUAGES.some((l) => l.id === value);

// localStorage and navigator are missing when the tests run in Node.
const storage = typeof localStorage === "undefined" ? null : localStorage;
let setting: LanguageSetting = ((stored) => (isLang(stored) ? stored : "system"))(
  storage?.getItem(KEY),
);
const listeners = new Set<() => void>();

export const languageSetting = () => setting;

/** The language Noot is shown in now. */
export function currentLang(): Lang {
  if (setting !== "system") return setting;
  const system = typeof navigator === "undefined" ? "" : navigator.language.toLowerCase();
  return LANGUAGES.find((l) => system.startsWith(l.id))?.id ?? "en";
}

const language = () => LANGUAGES.find((l) => l.id === currentLang()) ?? LANGUAGES[0];

/** The BCP 47 tag for Intl formatting, sorting and lowercasing. */
export const locale = () => language().locale;

/** Translates English text. {name} placeholders are filled in from vars. */
export function t(key: string, vars?: Record<string, string | number>): string {
  const dictionary: Record<string, string> | null = language().dictionary;
  let text = dictionary?.[key] ?? key;
  if (vars) text = text.replace(/\{(\w+)\}/g, (m, name: string) => String(vars[name] ?? m));
  return text;
}

/** Changes the language right away, for every component that uses useLang. */
export function setLanguage(next: LanguageSetting) {
  setting = next;
  if (next === "system") storage?.removeItem(KEY);
  else storage?.setItem(KEY, next);
  if (typeof document !== "undefined") document.documentElement.lang = currentLang();
  listeners.forEach((listener) => listener());
}

/**
 * An error from Rust or a thrown Error, in the current language when it is one of Noot's own
 * messages. Other errors, from SQLite for example, stay as they are.
 */
export function errorText(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${t(error.message)}` : t(String(error));
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Re-renders a component when the language changes. The app root uses it, so every screen does. */
export function useLang(): Lang {
  useSyncExternalStore(subscribe, languageSetting);
  return currentLang();
}
