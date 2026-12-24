/**
 * Minimal i18n: English text is the key, Swedish lives in `sv.ts`. Missing translations
 * fall back to English (and `i18n.test.ts` fails the build if any `t("…")` lacks one).
 *
 *   t("Look up")                       → "Slå upp"
 *   t("{n} devices", { n: 3 })         → "3 enheter"
 */
import { useSettings } from "@/stores/settings";
import { sv } from "./sv";

export type Lang = "en" | "sv";
export type LanguageSetting = "system" | Lang;

export function currentLang(): Lang {
  const setting = useSettings.getState().language;
  if (setting === "en" || setting === "sv") return setting;
  return typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("sv")
    ? "sv"
    : "en";
}

export function t(key: string, vars?: Record<string, string | number>): string {
  let text = currentLang() === "sv" ? (sv[key] ?? key) : key;
  if (vars) text = text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
  return text;
}

/** Subscribes a component to language changes; the app root uses it so every screen re-renders. */
export function useLang(): Lang {
  useSettings((s) => s.language);
  return currentLang();
}

/** BCP 47 tag for Intl formatting. */
export const locale = () => (currentLang() === "sv" ? "sv-SE" : "en-US");
