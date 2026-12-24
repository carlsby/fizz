import assert from "node:assert/strict";
import { test } from "vitest";
import { moveOldKeys } from "../src/oldKeys";

// A small in-memory Storage over store. Object.keys lists the stored keys, as for localStorage.
function storage(store: Record<string, string>): Storage {
  const methods = {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => void (store[key] = value),
    removeItem: (key: string) => void delete store[key],
  };
  return new Proxy(store, {
    get: (_, name) => methods[name as keyof typeof methods],
  }) as unknown as Storage;
}

test("old keys move to the new names", () => {
  const store = { "noot-next.theme": "dark", "noot-next.place": "{}", other: "x" };
  moveOldKeys(storage(store));
  assert.deepEqual(store, { "noot.theme": "dark", "noot.place": "{}", other: "x" });
});

test("a new key that already exists is kept", () => {
  const store = { "noot-next.theme": "dark", "noot.theme": "light" };
  moveOldKeys(storage(store));
  assert.deepEqual(store, { "noot.theme": "light" });
});
