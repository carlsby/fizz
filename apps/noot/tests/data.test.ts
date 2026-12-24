import { test } from "vitest";
import assert from "node:assert/strict";
import { plainText, prepareBackup } from "../src/data.js";

const sampleData = () => ({
  version: 2,
  folders: [{ id: "home", name: "Hem" }],
  notes: ["first", "second"].map((id) => ({
    id,
    title: "Rubrik",
    body: "Innehåll",
    folder_id: "home",
    favorite: false,
    trashed: false,
    created_at: 1000,
    updated_at: 1000,
  })),
});

test("backup import remaps ids and preserves folder relationships without mutating source", () => {
  const source = sampleData();
  const original = structuredClone(source);
  let id = 0;
  const result = prepareBackup(source, () => `import-${++id}`);
  assert.deepEqual(source, original);
  assert.equal(result.notes.length, source.notes.length);
  assert.equal(result.notes[0].folder_id, result.folders[0].id);
  assert.notEqual(result.notes[0].id, source.notes[0].id);
  assert.equal(result.notes[0].body, source.notes[0].body);
});

test("invalid backups fail before any data is written", () => {
  for (const corrupt of [
    (data) => {
      data.version = 99;
    },
    (data) => {
      data.notes[0].folder_id = "missing";
    },
    (data) => {
      data.notes[0].body = null;
    },
    (data) => {
      data.notes[0].created_at = -1;
    },
    (data) => {
      data.notes[0].favorite = "false";
    },
    (data) => {
      data.folders.push(data.folders[0]);
    },
    (data) => {
      data.notes.push(data.notes[0]);
    },
  ]) {
    const data = sampleData();
    corrupt(data);
    assert.throws(() => prepareBackup(data));
  }
});

test("unfiled and trashed notes survive backup round-trip", () => {
  const data = sampleData();
  data.notes[0].folder_id = null;
  data.notes[0].trashed = true;
  const imported = prepareBackup(JSON.parse(JSON.stringify(data)));
  assert.equal(imported.notes[0].folder_id, null);
  assert.equal(imported.notes[0].trashed, true);
});

test("note previews remove markdown markup while retaining content", () => {
  assert.equal(
    plainText("## En rubrik\n\n- [x] **Klart**\n[En länk](https://example.com)"),
    "En rubrik\n\nKlart\nEn länk",
  );
});
