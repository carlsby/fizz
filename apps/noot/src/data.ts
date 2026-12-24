import { hasFolderCycle } from "./folders.js";
import type { Backup, Folder, Note } from "./types";
import { t } from "./i18n";

export const newId = () => crypto.randomUUID();

export function plainText(body: string): string {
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

export const keepIds = (id: string) => id;

type Fields = Record<string, unknown>;

/** True for an object (and not null), whose fields can then be read and checked one by one. */
const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null;

interface BackupInput extends Fields {
  version: 2;
  folders: unknown[];
  notes: unknown[];
}

function isBackupInput(input: unknown): input is BackupInput {
  return (
    isFields(input) &&
    input.version === 2 &&
    Array.isArray(input.folders) &&
    Array.isArray(input.notes) &&
    input.folders.length <= 2000 &&
    input.notes.length <= 20000
  );
}

/** A folder in a backup. parent_id is checked separately, and is missing in older backups. */
function isBackupFolder(value: unknown): value is Fields & { id: string; name: string } {
  return (
    isFields(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    value.name.trim() !== "" &&
    [...value.name].length <= 80
  );
}

/** A note in a backup, apart from folder_id, which must point at a folder in the same backup. */
function isBackupNote(value: unknown): value is Fields & Omit<Note, "folder_id"> {
  return (
    isFields(value) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    [...value.title].length <= 300 &&
    typeof value.body === "string" &&
    new TextEncoder().encode(value.body).length <= 2000000 &&
    typeof value.favorite === "boolean" &&
    typeof value.trashed === "boolean" &&
    Number.isSafeInteger(value.created_at) &&
    (value.created_at as number) >= 0 &&
    Number.isSafeInteger(value.updated_at) &&
    (value.updated_at as number) >= 0
  );
}

/**
 * Checks a backup file and gives every folder and note a new id, so that importing it never
 * overwrites what is already there. Throws an Error with a message to show if anything is wrong.
 */
export function prepareBackup(
  input: unknown,
  idFactory: (oldId: string) => string = newId,
): Backup {
  if (!isBackupInput(input)) throw new Error(t("Choose a backup from Noot Next."));
  const ids = new Map<string, string>();
  const folders = input.folders.map((f): Folder => {
    if (!isBackupFolder(f) || ids.has(f.id))
      throw new Error(t("The backup contains an invalid folder."));
    const id = idFactory(f.id);
    ids.set(f.id, id);
    // A parent_id that is not a string is never among the ids, so the loop below rejects it.
    return { id, name: f.name.trim(), parent_id: (f.parent_id ?? null) as string | null };
  });
  // Parents may come later in the list, so they are mapped once all ids are known.
  // Backups from before subfolders have no parent_id at all.
  for (const folder of folders) {
    if (folder.parent_id === null) continue;
    const parent = ids.get(folder.parent_id);
    if (parent === undefined)
      throw new Error(t("The backup contains a subfolder whose parent folder is missing."));
    folder.parent_id = parent;
  }
  if (hasFolderCycle(folders)) throw new Error(t("The folders contain a circular reference."));
  const noteIds = new Set<string>();
  const notes = input.notes.map((n): Note => {
    const folderId = isFields(n) ? n.folder_id : undefined;
    // As for parent_id: a folder_id that is not a string is not found and is rejected.
    const folder = folderId == null ? null : ids.get(folderId as string);
    if (!isBackupNote(n) || noteIds.has(n.id) || folder === undefined)
      throw new Error(t("The backup contains an invalid note."));
    noteIds.add(n.id);
    return { ...n, id: idFactory(n.id), folder_id: folder };
  });
  return { version: 2, folders, notes };
}
