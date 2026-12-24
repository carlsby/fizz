import { describe, expect, it } from "vitest";
import { missingFrom, placeholderMismatches, textsIn } from "@fizz/i18n/testing";
import { sv } from "./sv";
import { TOOLS, type ToolCategory } from "@/tools/registry";
import { SECTIONS } from "@/features/settings/sections";
import { ACCENTS, SHORTCUT_LABELS } from "@/stores/settings";
import { RESOLVERS } from "@/features/dns/resolvers";

// Every app source file as text (tests excluded), and the shared components it uses.
const SOURCES = import.meta.glob(
  [
    "../**/*.ts",
    "../**/*.tsx",
    "../../../../packages/ui/src/**/*.tsx",
    "!../**/*.test.ts",
    "!../**/*.test.tsx",
  ],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;

describe("Swedish translations", () => {
  it("cover every t() literal", () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(20);
    expect(missingFrom(textsIn(SOURCES), sv)).toEqual([]);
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
    expect(missingFrom(keys, sv)).toEqual([]);
  });

  it("keep the same {placeholders} as the English text", () => {
    expect(placeholderMismatches(sv)).toEqual([]);
  });
});
