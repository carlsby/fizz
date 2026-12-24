import { test } from "vitest";
import assert from "node:assert/strict";
import {
  folderFamily,
  folderPath,
  folderTree,
  hasFolderCycle,
  withoutFolder,
} from "../src/folders.js";
import { prepareBackup } from "../src/data.js";

const folder = (id, parent_id = null) => ({ id, name: id, parent_id });
// "inner" comes before its parent on purpose.
const folders = [folder("inner", "sub"), folder("top"), folder("sub", "top"), folder("other")];

test("the tree lists subfolders below their parent and hides collapsed ones", () => {
  const rows = (collapsed) =>
    folderTree(folders, collapsed).map((r) => [r.folder.id, r.depth, r.hasChildren]);
  assert.deepEqual(rows(), [
    ["top", 0, true],
    ["sub", 1, true],
    ["inner", 2, false],
    ["other", 0, false],
  ]);
  assert.deepEqual(rows(new Set(["top"])), [
    ["top", 0, true],
    ["other", 0, false],
  ]);
  assert.equal(folderTree([folder("a", "missing")])[0].depth, 0);
});

test("path and family follow the hierarchy", () => {
  assert.deepEqual(
    folderPath(folders, "inner").map((f) => f.id),
    ["top", "sub", "inner"],
  );
  assert.deepEqual([...folderFamily(folders, "top")].sort(), ["inner", "sub", "top"]);
  assert.deepEqual(folderPath(folders, null), []);
});

test("removing a folder moves its contents up one level", () => {
  const notes = [{ id: "n", folder_id: "sub" }];
  const once = withoutFolder({ version: 2, folders, notes }, "sub");
  assert.equal(once.folders.find((f) => f.id === "inner").parent_id, "top");
  assert.equal(once.notes[0].folder_id, "top");
  assert.equal(withoutFolder(once, "top").notes[0].folder_id, null);
});

test("backups keep subfolders under new ids and still accept older files", () => {
  const result = prepareBackup({ version: 2, folders, notes: [] }, (id) => `new-${id}`);
  assert.equal(result.folders[0].parent_id, "new-sub");
  const old = prepareBackup({ version: 2, folders: [{ id: "a", name: "A" }], notes: [] });
  assert.equal(old.folders[0].parent_id, null);
});

test("backups with broken folder structures are rejected", () => {
  const load = (list) => () => prepareBackup({ version: 2, folders: list, notes: [] });
  assert.throws(load([folder("a", "missing")]), /saknas/);
  assert.throws(load([folder("a", "b"), folder("b", "a")]), /cirkelreferens/);
  assert.equal(hasFolderCycle(folders), false);
});
