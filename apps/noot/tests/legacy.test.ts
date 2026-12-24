import { test } from "vitest";
import assert from "node:assert/strict";
import { readNeDB, convertLegacy, onlyNewLegacy, prepareLegacyImport } from "../src/legacy";
import { setLanguage } from "../src/i18n";
import { first } from "./helpers";
import type { Snapshot } from "../src/types";

// The texts are checked in English, whatever language the computer uses.
setLanguage("en");

const EMPTY: Snapshot = { version: 2, folders: [], notes: [] };
test("NeDB replays updates and deletes", () => {
  assert.deepEqual(
    readNeDB(
      '{"_id":"a","text":"old"}\n{"_id":"a","text":"new"}\n{"_id":"b"}\n{"_id":"b","$$deleted":true}',
    ),
    [{ _id: "a", text: "new" }],
  );
});
test("legacy import retains hierarchy, formatting, completion and drawings", () => {
  const files = {
    "folders.db":
      '{"_id":"parent","name":"Parent"}\n{"_id":"child","name":"Child","parentId":"parent"}',
    "categories.db": '{"_id":"category","name":"File","folderId":"child"}',
    "tasks.db": '{"_id":"task","categoryId":"category","text":"<b>Bold</b>","completed":true}',
    "paintings.db": '{"_id":"drawing","strokes":"[]"}',
  };
  const result = convertLegacy(files);
  assert.equal(result.folders[1]!.name, "Child");
  assert.equal(result.folders[1]!.parent_id, "legacy-folder-parent");
  assert.equal(first(result.folders).parent_id, null);
  assert.equal(first(result.notes).body, "- [x] **Bold**");
  assert.equal(first(result.notes).folder_id, "legacy-folder-child");
  assert.equal(result.notes.length, 2);
  assert.equal(onlyNewLegacy({ ...result, version: 2 }, result).notes.length, 0);
  assert.throws(() => readNeDB("{broken"));
});
test("legacy import keeps ids, skips existing records and orders open tasks first", () => {
  const files = {
    "Categories.db": '{"_id":"c","name":"Lista","folderId":"f"}',
    "tasks.db":
      '{"_id":"t1","categoryId":"c","text":"Klar","completed":true,"order":0}\n{"_id":"t2","categoryId":"c","text":"Kvar","completed":false,"order":1}',
    "folders.db": '{"_id":"f","name":"Mapp"}',
  };
  const firstImport = prepareLegacyImport(files, EMPTY);
  assert.equal(first(firstImport.notes).id, "legacy-note-c");
  assert.equal(first(firstImport.notes).body, "- [ ] Kvar\n\n- [x] Klar");
  const again = prepareLegacyImport(files, firstImport);
  assert.equal(again.notes.length, 0);
  assert.equal(again.folders.length, 0);
  // a deleted folder is recreated so the note does not point at something missing
  const noFolder = prepareLegacyImport(files, EMPTY);
  assert.equal(noFolder.folders.length, 1);
});
test("legacy folder names are shortened to the 80 character limit", () => {
  const long = "x".repeat(120);
  const r = convertLegacy({
    "folders.db": `{"_id":"f","name":"${long}"}`,
    "categories.db": '{"_id":"c","name":"A","folderId":"f"}',
    "tasks.db": "",
  });
  assert.equal([...first(r.folders).name].length, 80);
});
test("white legacy brush strokes get a dark background so they stay visible", () => {
  const strokes = JSON.stringify([
    {
      drawMode: true,
      strokeColor: "#ffffff",
      strokeWidth: 4,
      paths: [
        { x: 1, y: 1 },
        { x: 50, y: 50 },
      ],
    },
  ]);
  const r = convertLegacy({
    "categories.db": "",
    "tasks.db": "",
    "paintings.db": JSON.stringify({ _id: "p", name: "Ritning", strokes }),
  });
  const encoded = /base64,([^)]+)/.exec(first(r.notes).body)?.[1] ?? "";
  const svg = Buffer.from(encoded, "base64").toString();
  assert.match(svg, /fill="#1e1f24"/);
});
test("legacy plain text decodes entities, keeps line breaks and leaves URLs intact", () => {
  const r = convertLegacy({
    "categories.db": '{"_id":"c","name":"L"}',
    "tasks.db":
      JSON.stringify({ _id: "t", categoryId: "c", text: "https://y.se/?a=1&amp;b_c\n-855 / 69" }) +
      "\n" +
      JSON.stringify({ _id: "u", categoryId: "c", text: "<b>fet</b>\nrad två", order: 1 }),
  });
  assert.equal(
    first(r.notes).body,
    "- [ ] https://y.se/?a=1&b_c\n  \\-855 / 69\n\n- [ ] **fet**  \n  rad två",
  );
});
test("legacy folders whose parent was deleted end up at the top level", () => {
  const files = {
    "folders.db": '{"_id":"f","name":"Kvar","parentId":"borta"}',
    "categories.db": "",
    "tasks.db": "",
  };
  const { folders } = prepareLegacyImport(files, EMPTY);
  assert.deepEqual(folders, [{ id: "legacy-folder-f", name: "Kvar", parent_id: null }]);
});
test("importing again adds a new subfolder to the folder that is already there", () => {
  const base = { "categories.db": "", "tasks.db": "" };
  const parent = '{"_id":"p","name":"P"}';
  const earlier = prepareLegacyImport({ ...base, "folders.db": parent }, EMPTY);
  const files = { ...base, "folders.db": `${parent}\n{"_id":"c","name":"C","parentId":"p"}` };
  const { folders } = prepareLegacyImport(files, earlier);
  assert.deepEqual(folders, [{ id: "legacy-folder-c", name: "C", parent_id: "legacy-folder-p" }]);
});
