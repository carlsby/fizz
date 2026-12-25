import { describe, expect, it } from "vitest";
import { missingFrom, placeholderMismatches, textsIn } from "@fizz/i18n/testing";
import { sv } from "./sv";
import { CLEANERS } from "@/cleaners/registry";
import { AREAS } from "@/app/Sidebar";
import { SAFETY_LABELS } from "@/components/SafetyBadge";
import { UNINSTALL_HINTS } from "@/features/games/GameList";
import { SKIP_REASONS } from "@/components/skipReasons";

// Every source file as text (tests excluded), the shared components, and the Rust error messages
// the interface shows.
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

const RUST = import.meta.glob(["../../src-tauri/src/**/*.rs", "../../../../crates/*/src/**/*.rs"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

/** The `#[error("…")]` messages without placeholders: the ones the interface translates. */
function rustMessages(): string[] {
  const found = new Set<string>();
  for (const source of Object.values(RUST)) {
    for (const m of source.matchAll(/#\[error\("((?:[^"\\{]|\\.)*)"\)\]/g))
      if (m[1]) found.add(m[1]);
  }
  return [...found];
}

describe("Swedish translations", () => {
  it("cover every t() literal", () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(20);
    expect(missingFrom(textsIn(SOURCES), sv)).toEqual([]);
  });

  it("cover labels that are translated where they are shown", () => {
    const keys = [
      ...CLEANERS.flatMap((c) => [c.name, c.description, c.whenRemoved]),
      ...AREAS.map((a) => a.label),
      ...Object.values(SAFETY_LABELS),
      ...Object.values(UNINSTALL_HINTS).filter((h): h is string => h !== null),
      ...Object.values(SKIP_REASONS),
      "Moving",
      "In quarantine",
      "Restored",
      "Emptied",
      "Removed",
      "Skipped",
    ];
    expect(missingFrom(keys, sv)).toEqual([]);
  });

  it("cover the error messages from Rust", () => {
    const messages = rustMessages();
    expect(messages).toContain("Scan this category again before cleaning it.");
    expect(missingFrom(messages, sv)).toEqual([]);
  });

  it("keep the same {placeholders} as the English text", () => {
    expect(placeholderMismatches(sv)).toEqual([]);
  });
});
