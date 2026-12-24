import { test } from "vitest";
import assert from "node:assert/strict";
import { sv } from "../src/i18n/sv";

// Every source file as text, except the dictionaries and index.ts, whose comments show examples.
const SOURCES = import.meta.glob(
  ["../src/**/*.{ts,tsx}", "!../src/i18n/index.ts", "!../src/i18n/sv.ts"],
  {
    query: "?raw",
    import: "default",
    eager: true,
  },
) as Record<string, string>;

/** Every text passed to t("…"). */
function keys(): Set<string> {
  const found = new Set<string>();
  for (const text of Object.values(SOURCES))
    for (const match of text.matchAll(/\bt\(\s*"((?:[^"\\]|\\.)*)"/g))
      found.add(JSON.parse(`"${match[1]}"`));
  return found;
}

test("every text has a Swedish translation", () => {
  assert.ok(Object.keys(SOURCES).length > 10);
  assert.deepEqual(
    [...keys()].filter((key) => !(key in sv)),
    [],
  );
});

test("translations keep the same {placeholders} as the English text", () => {
  const names = (text: string) =>
    [...text.matchAll(/\{(\w+)\}/g)]
      .map((m) => m[1])
      .sort()
      .join(",");
  assert.deepEqual(
    Object.entries(sv).filter(([en, text]) => names(en) !== names(text)),
    [],
  );
});
