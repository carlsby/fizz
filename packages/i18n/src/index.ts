/**
 * Translations for the Fizz apps. The English text is the key, and every other language has a
 * dictionary that maps it to its own text. A missing entry falls back to English.
 *
 *   t("New note")              → "Ny anteckning"
 *   t("{n} notes", { n: 3 })   → "3 anteckningar"
 *
 * Each app keeps its own dictionaries and decides where the language setting is stored.
 */
import { useSyncExternalStore } from "react";

export interface Language {
  /** Matched against the start of the system language, such as "sv" in "sv-SE". */
  readonly id: string;
  /** The language's own name, shown in Settings. */
  readonly name: string;
  /** The BCP 47 tag for Intl formatting, sorting and lowercasing. */
  readonly locale: string;
  /** Null for English, which is the text in the code. */
  readonly dictionary: Readonly<Record<string, string>> | null;
}

/** Where the app keeps the language setting. "system" follows the language Windows uses. */
export interface LanguageSource<Id extends string> {
  get(): "system" | Id;
  /** Calls listener when the setting changes, and returns a function that stops it. */
  subscribe(listener: () => void): () => void;
}

export type Vars = Record<string, string | number>;

/** Fills in {name} placeholders. A placeholder without a value is left as it is. */
export function fill(text: string, vars?: Vars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

/** The system language, or "" where there is none, as when tests run in Node. */
const systemLanguage = () =>
  typeof navigator === "undefined" ? "" : navigator.language.toLowerCase();

export function createI18n<const L extends readonly [Language, ...Language[]]>(
  languages: L,
  source: LanguageSource<L[number]["id"]>,
) {
  type Lang = L[number]["id"];

  /** The language the app is shown in now. Falls back to the first language. */
  function currentLang(): Lang {
    const setting = source.get();
    if (setting !== "system") return setting;
    const system = systemLanguage();
    return (languages.find((l) => system.startsWith(l.id)) ?? languages[0]).id;
  }

  const language = (): Language => {
    const id = currentLang();
    return languages.find((l) => l.id === id) ?? languages[0];
  };

  return {
    languages,
    currentLang,
    /** The BCP 47 tag of the current language. */
    locale: () => language().locale,
    /** Translates English text, and fills in {name} placeholders from vars. */
    t: (key: string, vars?: Vars) => fill(language().dictionary?.[key] ?? key, vars),
    /** Re-renders a component when the language changes. Used at the app root, so every screen does. */
    useLang(): Lang {
      useSyncExternalStore(source.subscribe, source.get);
      return currentLang();
    },
  };
}

/**
 * A language setting kept in localStorage under key, for apps without a settings store. Without
 * localStorage, as in tests, it is kept in memory.
 */
export function storedLanguage<const Id extends string>(key: string, ids: readonly Id[]) {
  const storage = typeof localStorage === "undefined" ? null : localStorage;
  const isId = (value: unknown): value is Id => ids.includes(value as Id);
  const stored = storage?.getItem(key);
  let setting: "system" | Id = isId(stored) ? stored : "system";
  const listeners = new Set<() => void>();
  return {
    get: () => setting,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    set(next: "system" | Id) {
      setting = next;
      if (next === "system") storage?.removeItem(key);
      else storage?.setItem(key, next);
      listeners.forEach((listener) => listener());
    },
  } satisfies LanguageSource<Id> & { set(next: "system" | Id): void };
}
