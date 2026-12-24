/**
 * Noot's translations, built on @fizz/i18n. Swedish lives in `sv.ts`, and tests/i18n.test.ts
 * fails when a t("…") call has no Swedish entry.
 *
 *   t("New note")                 → "Ny anteckning"
 *   t("{n} notes", { n: 3 })      → "3 anteckningar"
 *
 * A new language needs a dictionary file and a line in LANGUAGES.
 */
import { createI18n, storedLanguage } from "@fizz/i18n";
import { sv } from "./sv";

/** The languages to choose from. English needs no dictionary: it is the text in the code. */
export const LANGUAGES = [
  { id: "en", name: "English", locale: "en-US", dictionary: null },
  { id: "sv", name: "Svenska", locale: "sv-SE", dictionary: sv },
] as const;

export type Lang = (typeof LANGUAGES)[number]["id"];
/** "system" follows the language Windows shows its menus in. */
export type LanguageSetting = "system" | Lang;

// Noot has no settings store, so the choice is kept in localStorage.
const setting = storedLanguage(
  "noot.language",
  LANGUAGES.map((l) => l.id),
);

export const { t, locale, currentLang, useLang } = createI18n(LANGUAGES, setting);
export const languageSetting = setting.get;

/** Changes the language right away, for every component that uses useLang. */
export function setLanguage(next: LanguageSetting) {
  setting.set(next);
  if (typeof document !== "undefined") document.documentElement.lang = currentLang();
}

/**
 * An error from Rust or a thrown Error, in the current language when it is one of Noot's own
 * messages. Other errors, from SQLite for example, stay as they are.
 */
export function errorText(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${t(error.message)}` : t(String(error));
}
