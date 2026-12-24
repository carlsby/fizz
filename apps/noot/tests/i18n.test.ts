import { test } from "vitest";
import assert from "node:assert/strict";
import { sv } from "../src/i18n/sv";

// Every source file as text, except the dictionaries and index.ts, whose comments show examples.
// Rust is included for the error messages it sends to the interface.
const SOURCES = import.meta.glob(
  [
    "../src/**/*.{ts,tsx}",
    "!../src/i18n/index.ts",
    "!../src/i18n/sv.ts",
    "../src-tauri/src/**/*.rs",
  ],
  {
    query: "?raw",
    import: "default",
    eager: true,
  },
) as Record<string, string>;

/** Every text passed to t("…"), and every message Rust returns with Err("…") or map_err. */
function keys(): Set<string> {
  const found = new Set<string>();
  for (const [path, text] of Object.entries(SOURCES)) {
    const pattern = path.endsWith(".rs")
      ? /(?:\bErr\(|map_err\(\|_\| )"((?:[^"\\]|\\.)*)"/g
      : /\bt\(\s*"((?:[^"\\]|\\.)*)"/g;
    for (const match of text.matchAll(pattern)) found.add(JSON.parse(`"${match[1]}"`));
  }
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
