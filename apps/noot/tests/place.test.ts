import { test } from "vitest";
import assert from "node:assert/strict";
import { readPlace, resolvePlace, writePlace } from "../src/place";
import type { Folder, Note } from "../src/types";

const views = ["all", "favorites", "trash"];
const note = (id: string, trashed: boolean): Note => ({
  id,
  title: "",
  body: "",
  folder_id: null,
  favorite: false,
  trashed,
  created_at: 0,
  updated_at: 0,
});
const data: { folders: Folder[]; notes: Note[] } = {
  folders: [{ id: "f", name: "f", parent_id: null }],
  notes: [note("new", false), note("old", false), note("gone", true)],
};
const start = { view: "all", note: "new", editor: false, scroll: 0 };

test("the last note, folder and scroll position are restored", () => {
  const place = { view: "f", note: "old", editor: true, scroll: 240 };
  assert.deepEqual(resolvePlace(place, data, views), place);
  const trash = { view: "trash", note: "gone", editor: true, scroll: 0 };
  assert.deepEqual(resolvePlace(trash, data, views), trash);
});

test("places that no longer exist fall back to all notes", () => {
  assert.deepEqual(resolvePlace({}, data, views), start);
  assert.deepEqual(resolvePlace({ view: "x", note: "x", scroll: 9 }, data, views), start);
  assert.deepEqual(resolvePlace({ view: "f", note: "gone", scroll: 9 }, data, views), start);
  assert.equal(resolvePlace({ view: "deleted", note: "old" }, data, views).note, "old");
  assert.equal(resolvePlace({}, { folders: [], notes: [] }, views).note, null);
});

test("damaged storage is ignored", () => {
  let value = "{broken";
  const storage = { getItem: () => value, setItem: (_: string, v: string) => (value = v) };
  assert.deepEqual(readPlace(storage), {});
  writePlace({ view: "f" }, storage);
  assert.deepEqual(readPlace(storage), { view: "f" });
});
