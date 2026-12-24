import assert from "node:assert/strict";

/** The first item of a list. Fails the test if the list is empty. */
export function first<T>(list: readonly T[]): T {
  const [item] = list;
  assert.ok(item !== undefined, "the list is empty");
  return item;
}
