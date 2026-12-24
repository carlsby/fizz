import { test } from "vitest";
import assert from "node:assert/strict";
import { readNeDB, convertLegacy, onlyNewLegacy, prepareLegacyImport } from "../src/legacy.js";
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
  assert.equal(result.folders[1].name, "Child");
  assert.equal(result.folders[1].parent_id, "legacy-folder-parent");
  assert.equal(result.folders[0].parent_id, null);
  assert.equal(result.notes[0].body, "- [x] **Bold**");
  assert.equal(result.notes[0].folder_id, "legacy-folder-child");
  assert.equal(result.notes.length, 2);
  assert.equal(onlyNewLegacy(result, result).notes.length, 0);
  assert.throws(() => readNeDB("{broken"));
});
test("legacy import keeps ids, skips existing records and orders open tasks first", () => {
  const files = {
    "Categories.db": '{"_id":"c","name":"Lista","folderId":"f"}',
    "tasks.db":
      '{"_id":"t1","categoryId":"c","text":"Klar","completed":true,"order":0}\n{"_id":"t2","categoryId":"c","text":"Kvar","completed":false,"order":1}',
    "folders.db": '{"_id":"f","name":"Mapp"}',
  };
  const first = prepareLegacyImport(files, { folders: [], notes: [] });
  assert.equal(first.notes[0].id, "legacy-note-c");
  assert.equal(first.notes[0].body, "- [ ] Kvar\n\n- [x] Klar");
  const again = prepareLegacyImport(files, first);
  assert.equal(again.notes.length, 0);
  assert.equal(again.folders.length, 0);
  // a deleted folder is recreated so the note does not point at something missing
  const noFolder = prepareLegacyImport(files, { folders: [], notes: [] });
  assert.equal(noFolder.folders.length, 1);
});
test("legacy folder names are shortened to the 80 character limit", () => {
  const long = "x".repeat(120);
  const r = convertLegacy({
    "folders.db": `{"_id":"f","name":"${long}"}`,
    "categories.db": '{"_id":"c","name":"A","folderId":"f"}',
    "tasks.db": "",
  });
  assert.equal([...r.folders[0].name].length, 80);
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
  const svg = Buffer.from(r.notes[0].body.match(/base64,([^)]+)/)[1], "base64").toString();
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
    r.notes[0].body,
    "- [ ] https://y.se/?a=1&b_c\n  \\-855 / 69\n\n- [ ] **fet**  \n  rad två",
  );
});
test("legacy folders whose parent was deleted end up at the top level", () => {
  const files = {
    "folders.db": '{"_id":"f","name":"Kvar","parentId":"borta"}',
    "categories.db": "",
    "tasks.db": "",
  };
  const { folders } = prepareLegacyImport(files, { folders: [], notes: [] });
  assert.deepEqual(folders, [{ id: "legacy-folder-f", name: "Kvar", parent_id: null }]);
});
test("importing again adds a new subfolder to the folder that is already there", () => {
  const base = { "categories.db": "", "tasks.db": "" };
  const parent = '{"_id":"p","name":"P"}';
  const first = prepareLegacyImport({ ...base, "folders.db": parent }, { folders: [], notes: [] });
  const files = { ...base, "folders.db": `${parent}\n{"_id":"c","name":"C","parentId":"p"}` };
  const { folders } = prepareLegacyImport(files, first);
  assert.deepEqual(folders, [{ id: "legacy-folder-c", name: "C", parent_id: "legacy-folder-p" }]);
});
