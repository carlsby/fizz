import { test } from "vitest";
import assert from "node:assert/strict";
import { missingFrom, placeholderMismatches, textsIn } from "@fizz/i18n/testing";
import { sv } from "../src/i18n/sv";

// Every source file as text, except the dictionaries and index.ts, whose comments show examples.
// Rust is included for the error messages it sends to the interface, also from the shared crates.
const SOURCES = import.meta.glob(
  [
    "../src/**/*.{ts,tsx}",
    "!../src/i18n/index.ts",
    "!../src/i18n/sv.ts",
    "../src-tauri/src/**/*.rs",
    "../../../crates/fizz-shell/src/**/*.rs",
  ],
  {
    query: "?raw",
    import: "default",
    eager: true,
  },
) as Record<string, string>;

/**
 * Every text passed to t("…"), every message Rust returns with Err("…") or map_err, and every
 * #[error("…")] without a {placeholder}.
 */
function texts(): string[] {
  const by = (rust: boolean) =>
    Object.fromEntries(Object.entries(SOURCES).filter(([path]) => path.endsWith(".rs") === rust));
  return [
    ...textsIn(by(false)),
    ...textsIn(by(true), /(?:\bErr\(|map_err\(\|_\| )"((?:[^"\\]|\\.)*)"/),
    ...textsIn(by(true), /#\[error\("((?:[^"\\{]|\\.)*)"\)\]/),
  ];
}

test("every text has a Swedish translation", () => {
  assert.ok(Object.keys(SOURCES).length > 10);
  assert.deepEqual(missingFrom(texts(), sv), []);
});

test("translations keep the same {placeholders} as the English text", () => {
  assert.deepEqual(placeholderMismatches(sv), []);
});
