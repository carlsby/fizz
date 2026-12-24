/**
 * Bloop's translations, built on @fizz/i18n. Swedish lives in `sv.ts`, and the language setting
 * in the settings store. `i18n.test.ts` fails if any `t("…")` lacks a Swedish text.
 *
 *   t("Look up")                       → "Slå upp"
 *   t("{n} devices", { n: 3 })         → "3 enheter"
 */
import { createI18n } from "@fizz/i18n";
import { setTranslator } from "@fizz/ui";
import { useSettings } from "@/stores/settings";
import { sv } from "./sv";

const LANGUAGES = [
  { id: "en", name: "English", locale: "en-US", dictionary: null },
  { id: "sv", name: "Svenska", locale: "sv-SE", dictionary: sv },
] as const;

export type Lang = (typeof LANGUAGES)[number]["id"];
export type LanguageSetting = "system" | Lang;

export const { t, locale, currentLang, useLang } = createI18n(LANGUAGES, {
  get: () => useSettings.getState().language,
  subscribe: (listener) => useSettings.subscribe(listener),
});

// The shared components show their few texts in the app's language.
setTranslator(t);
