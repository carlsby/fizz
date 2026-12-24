import { test } from "vitest";
import assert from "node:assert/strict";
import {
  folderFamily,
  folderPath,
  folderTree,
  hasFolderCycle,
  withoutFolder,
} from "../src/folders";
import { prepareBackup } from "../src/data";
import type { Folder, Note } from "../src/types";
import { first } from "./helpers";
import { setLanguage } from "../src/i18n";

// The error messages are checked in English, whatever language the computer uses.
setLanguage("en");

const folder = (id: string, parent_id: string | null = null): Folder => ({
  id,
  name: id,
  parent_id,
});
// "inner" comes before its parent on purpose.
const folders = [folder("inner", "sub"), folder("top"), folder("sub", "top"), folder("other")];

test("the tree lists subfolders below their parent and hides collapsed ones", () => {
  const rows = (collapsed?: Set<string>) =>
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
  assert.equal(first(folderTree([folder("a", "missing")])).depth, 0);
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
  const notes: Note[] = [
    {
      id: "n",
      title: "",
      body: "",
      folder_id: "sub",
      favorite: false,
      trashed: false,
      created_at: 0,
      updated_at: 0,
    },
  ];
  const once = withoutFolder({ version: 2, folders, notes }, "sub");
  assert.equal(once.folders.find((f) => f.id === "inner")?.parent_id, "top");
  assert.equal(first(once.notes).folder_id, "top");
  assert.equal(first(withoutFolder(once, "top").notes).folder_id, null);
});

test("backups keep subfolders under new ids and still accept older files", () => {
  const result = prepareBackup({ version: 2, folders, notes: [] }, (id) => `new-${id}`);
  assert.equal(first(result.folders).parent_id, "new-sub");
  const old = prepareBackup({ version: 2, folders: [{ id: "a", name: "A" }], notes: [] });
  assert.equal(first(old.folders).parent_id, null);
});

test("backups with broken folder structures are rejected", () => {
  const load = (list: Folder[]) => () => prepareBackup({ version: 2, folders: list, notes: [] });
  assert.throws(load([folder("a", "missing")]), /parent folder is missing/);
  assert.throws(load([folder("a", "b"), folder("b", "a")]), /circular reference/);
  assert.equal(hasFolderCycle(folders), false);
});
