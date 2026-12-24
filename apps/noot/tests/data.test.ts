import { test } from "vitest";
import assert from "node:assert/strict";
import { plainText, prepareBackup } from "../src/data";
import { first } from "./helpers";

/** A backup as plain JSON, so the tests can also break it in ways the types would not allow. */
interface RawBackup {
  version: unknown;
  folders: Record<string, unknown>[];
  notes: Record<string, unknown>[];
}

const sampleData = (): RawBackup => ({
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
  assert.equal(first(result.notes).folder_id, first(result.folders).id);
  assert.notEqual(first(result.notes).id, first(source.notes).id);
  assert.equal(first(result.notes).body, first(source.notes).body);
});

test("invalid backups fail before any data is written", () => {
  const corruptions: ((data: RawBackup) => void)[] = [
    (data) => {
      data.version = 99;
    },
    (data) => {
      first(data.notes).folder_id = "missing";
    },
    (data) => {
      first(data.notes).body = null;
    },
    (data) => {
      first(data.notes).created_at = -1;
    },
    (data) => {
      first(data.notes).favorite = "false";
    },
    (data) => {
      data.folders.push(first(data.folders));
    },
    (data) => {
      data.notes.push(first(data.notes));
    },
  ];
  for (const corrupt of corruptions) {
    const data = sampleData();
    corrupt(data);
    assert.throws(() => prepareBackup(data));
  }
});

test("unfiled and trashed notes survive backup round-trip", () => {
  const data = sampleData();
  first(data.notes).folder_id = null;
  first(data.notes).trashed = true;
  const imported = prepareBackup(JSON.parse(JSON.stringify(data)));
  assert.equal(first(imported.notes).folder_id, null);
  assert.equal(first(imported.notes).trashed, true);
});

test("note previews remove markdown markup while retaining content", () => {
  assert.equal(
    plainText("## En rubrik\n\n- [x] **Klart**\n[En länk](https://example.com)"),
    "En rubrik\n\nKlart\nEn länk",
  );
});
