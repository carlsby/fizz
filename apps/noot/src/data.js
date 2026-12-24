import { invoke, isTauri } from "@tauri-apps/api/core";
import { hasFolderCycle, withoutFolder } from "./folders.js";

export const native = isTauri();
const KEY = "noot-next.preview.v2";
export const newId = () => crypto.randomUUID();

function readPreview() {
  const stored = localStorage.getItem(KEY);
  return stored ? JSON.parse(stored) : { version: 2, folders: [], notes: [] };
}

export async function api(command, args = {}) {
  if (native) return invoke(command, args);
  const data = readPreview();
  if (command === "get_snapshot") return data;
  if (command === "save_note") {
    const index = data.notes.findIndex((n) => n.id === args.note.id);
    if (index >= 0) data.notes[index] = args.note;
    else data.notes.push(args.note);
  } else if (command === "save_folder") {
    const index = data.folders.findIndex((f) => f.id === args.folder.id);
    if (index >= 0) data.folders[index] = args.folder;
    else data.folders.push(args.folder);
  } else if (command === "delete_folder") {
    Object.assign(data, withoutFolder(data, args.id));
  } else if (command === "delete_note") {
    data.notes = data.notes.filter((n) => n.id !== args.id || !n.trashed);
  } else if (command === "import_backup") {
    data.folders.push(...args.data.folders);
    data.notes.push(...args.data.notes);
  } else throw new Error("Okänd åtgärd");
  localStorage.setItem(KEY, JSON.stringify(data));
}

export function plainText(body) {
  return body
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^[ \t]{0,3}(?:#{1,6}[ \t]|>[ \t]|[-*+][ \t](?:\[[ xX]\][ \t])?)/gm, "")
    .replace(/\\([\\`*_{}[\]()#+\-.!<>~|])/g, "\u0000$1")
    .replace(/<\/?u>/gi, "")
    .replace(/[*_`~]/g, "")
    .replaceAll("\u0000", "")
    .trim();
}

export const keepIds = (id) => id;

export function prepareBackup(input, idFactory = newId) {
  if (
    input?.version !== 2 ||
    !Array.isArray(input.folders) ||
    !Array.isArray(input.notes) ||
    input.folders.length > 2000 ||
    input.notes.length > 20000
  )
    throw new Error("Välj en säkerhetskopia från Noot Next.");
  const ids = new Map();
  const folders = input.folders.map((f) => {
    if (
      typeof f.id !== "string" ||
      ids.has(f.id) ||
      typeof f.name !== "string" ||
      !f.name.trim() ||
      [...f.name].length > 80
    )
      throw new Error("Säkerhetskopian innehåller en ogiltig mapp.");
    const id = idFactory(f.id);
    ids.set(f.id, id);
    return { id, name: f.name.trim(), parent_id: f.parent_id ?? null };
  });
  // Parents may come later in the list, so they are mapped once all ids are known.
  // Backups from before subfolders have no parent_id at all.
  for (const folder of folders) {
    if (folder.parent_id === null) continue;
    if (!ids.has(folder.parent_id))
      throw new Error("Säkerhetskopian innehåller en undermapp vars överordnade mapp saknas.");
    folder.parent_id = ids.get(folder.parent_id);
  }
  if (hasFolderCycle(folders)) throw new Error("Mapparna innehåller en cirkelreferens.");
  const noteIds = new Set();
  const notes = input.notes.map((n) => {
    if (
      typeof n.id !== "string" ||
      noteIds.has(n.id) ||
      typeof n.title !== "string" ||
      [...n.title].length > 300 ||
      typeof n.body !== "string" ||
      new TextEncoder().encode(n.body).length > 2000000 ||
      typeof n.favorite !== "boolean" ||
      typeof n.trashed !== "boolean" ||
      !Number.isSafeInteger(n.created_at) ||
      n.created_at < 0 ||
      !Number.isSafeInteger(n.updated_at) ||
      n.updated_at < 0 ||
      (n.folder_id != null && !ids.has(n.folder_id))
    )
      throw new Error("Säkerhetskopian innehåller en ogiltig anteckning.");
    noteIds.add(n.id);
    return {
      ...n,
      id: idFactory(n.id),
      folder_id: n.folder_id == null ? null : ids.get(n.folder_id),
    };
  });
  return { version: 2, folders, notes };
}
