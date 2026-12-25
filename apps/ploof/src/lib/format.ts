import { locale, t } from "@/i18n";

const UNITS = ["B", "KB", "MB", "GB", "TB"];

/** A size in bytes as text, such as "1.4 GB" (or "1,4 GB" in Swedish). */
export function formatBytes(bytes: number, lang = locale()): string {
  let value = Math.max(0, bytes);
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1;
  const number = new Intl.NumberFormat(lang, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: false,
  }).format(value);
  return `${number} ${UNITS[unit]}`;
}

/** How long ago a time was, such as "3 days ago". */
/** A share from 0 to 1 as a whole percentage, such as "42 %" in Swedish. */
export function formatPercent(share: number): string {
  return new Intl.NumberFormat(locale(), { style: "percent", maximumFractionDigits: 0 }).format(
    Math.min(1, Math.max(0, share)),
  );
}

export function relativeTime(ms: number, now = Date.now()): string {
  const minutes = Math.round((now - ms) / 60000);
  if (minutes < 1) return t("just now");
  if (minutes < 60) return t("{n} min ago", { n: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t("{n} h ago", { n: hours });
  const days = Math.round(hours / 24);
  if (days === 1) return t("yesterday");
  if (days < 60) return t("{n} days ago", { n: days });
  const months = Math.round(days / 30.4);
  if (months < 24) return t("{n} months ago", { n: months });
  return t("{n} years ago", { n: Math.floor(days / 365.25) });
}

/** A date and time in the interface's language. */
export function formatDateTime(ms: number, lang = locale()): string {
  return new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(ms);
}
