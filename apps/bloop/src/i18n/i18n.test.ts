import { describe, expect, it } from "vitest";
import { sv } from "./sv";
import { TOOLS, type ToolCategory } from "@/tools/registry";
import { SECTIONS } from "@/features/settings/sections";
import { ACCENTS, SHORTCUT_LABELS } from "@/stores/settings";
import { RESOLVERS } from "@/features/dns/resolvers";

// Every app source file as text (tests excluded).
const SOURCES = import.meta.glob(
  ["../**/*.ts", "../**/*.tsx", "!../**/*.test.ts", "!../**/*.test.tsx"],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;

/** Every literal passed to t("…") in the app. */
function literalKeys(): Set<string> {
  const keys = new Set<string>();
  for (const text of Object.values(SOURCES)) {
    for (const m of text.matchAll(/\bt\(\s*"((?:[^"\\]|\\.)*)"/g))
      keys.add(JSON.parse(`"${m[1]}"`));
  }
  return keys;
}

describe("Swedish translations", () => {
  it("cover every t() literal", () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(20);
    const missing = [...literalKeys()].filter((k) => !(k in sv));
    expect(missing).toEqual([]);
  });

  it("cover labels that are translated where they are shown", () => {
    const categories: ToolCategory[] = ["DNS", "Network", "Utilities", "App"];
    const keys = [
      ...TOOLS.flatMap((t) => [t.name, t.description]),
      ...categories,
      ...SECTIONS,
      ...Object.values(SHORTCUT_LABELS),
      ...ACCENTS.map((a) => a.name),
      ...RESOLVERS.filter((r) => r.id === "system" || r.id === "custom").map((r) => r.label),
    ];
    expect(keys.filter((k) => !(k in sv))).toEqual([]);
  });

  it("keep the same {placeholders} as the English text", () => {
    const names = (s: string) =>
      [...s.matchAll(/\{(\w+)\}/g)]
        .map((m) => m[1])
        .sort()
        .join(",");
    const wrong = Object.entries(sv).filter(([en, text]) => names(en) !== names(text));
    expect(wrong).toEqual([]);
  });
});
