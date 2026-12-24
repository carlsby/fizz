import type { ExecEnv } from "./ipc";
import { locale, t } from "@/i18n";

export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

export function envLabel(env: ExecEnv): string {
  switch (env.kind) {
    case "powershell":
      return "PowerShell";
    case "cmd":
      return t("Command Prompt");
    case "wsl":
      return env.distro;
  }
}

export function envLongLabel(env: ExecEnv): string {
  return env.kind === "wsl" ? `WSL · ${env.distro}` : `Windows · ${envLabel(env)}`;
}

export function envKey(env: ExecEnv): string {
  return env.kind === "wsl" ? `wsl:${env.distro}` : env.kind;
}

export function envFromKey(key: string): ExecEnv {
  if (key.startsWith("wsl:")) return { kind: "wsl", distro: key.slice(4) };
  return key === "cmd" ? { kind: "cmd" } : { kind: "powershell" };
}

export function sameEnv(a: ExecEnv, b: ExecEnv) {
  return envKey(a) === envKey(b);
}

export function formatMs(ms: number): string {
  if (ms < 1) return `${ms.toFixed(2)} ms`;
  if (ms < 100) return `${ms.toFixed(1)} ms`;
  if (ms < 10_000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

export function formatTtl(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const parts: string[] = [];
  const d = Math.floor(sec / 86400),
    h = Math.floor((sec % 86400) / 3600),
    m = Math.floor((sec % 3600) / 60),
    s = sec % 60;
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  if (s && !d) parts.push(`${s}s`);
  return parts.join(" ");
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB"];
  let v = n / 1024,
    i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`;
}

export function relativeTime(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 45) return t("just now");
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: "auto", style: "short" });
  const m = Math.round(s / 60);
  if (m < 60) return rtf.format(-m, "minute");
  const h = Math.round(m / 60);
  if (h < 24) return rtf.format(-h, "hour");
  const d = Math.round(h / 24);
  if (d < 7) return rtf.format(-d, "day");
  return new Date(ts).toLocaleDateString(locale());
}

export async function copyText(text: string) {
  await navigator.clipboard.writeText(text);
}

export function debounce<A extends unknown[]>(fn: (...a: A) => void, ms: number) {
  let t: ReturnType<typeof setTimeout> | undefined;
  const d = (...a: A) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
  d.flush = (...a: A) => {
    clearTimeout(t);
    fn(...a);
  };
  return d;
}

export function uid(prefix = "") {
  return prefix + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

/** Picks black or white text for a background color. */
export function contrastText(hex: string): string {
  const h = hex.replace("#", "");
  const full =
    h.length === 3
      ? h
          .split("")
          .map((c) => c + c)
          .join("")
      : h;
  const n = parseInt(full, 16);
  const [r = 0, g = 0, b = 0] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.38 ? "#0b0b0b" : "#ffffff";
}
