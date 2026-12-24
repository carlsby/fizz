/**
 * Typed wrappers around the Tauri commands in src-tauri/src/lib.rs. Keep them in step with the
 * #[tauri::command] signatures there. Every call to Rust goes through this file.
 *
 * In the browser preview there is no Rust side. The commands that read and change notes and
 * folders then work on a copy in localStorage, and the others throw.
 */
import { invoke, isTauri } from "@tauri-apps/api/core";
import { withoutFolder } from "../folders.js";
import type { Folder, Note, Snapshot } from "../types";
import { t } from "../i18n";

/** True in the desktop app, false in the browser preview. */
export const native = isTauri();

const PREVIEW_KEY = "noot.preview.v2";

function readPreview(): Snapshot {
  const stored = localStorage.getItem(PREVIEW_KEY);
  return stored ? (JSON.parse(stored) as Snapshot) : { version: 2, folders: [], notes: [] };
}

function writePreview(data: Snapshot): void {
  localStorage.setItem(PREVIEW_KEY, JSON.stringify(data));
}

function notInPreview(): never {
  throw new Error(t("Unknown action"));
}

/** Replaces the item with the same id, or adds it at the end. */
function upsert<T extends { id: string }>(list: T[], item: T): void {
  const index = list.findIndex((existing) => existing.id === item.id);
  if (index >= 0) list[index] = item;
  else list.push(item);
}

export async function getSnapshot(): Promise<Snapshot> {
  if (native) return invoke<Snapshot>("get_snapshot");
  return readPreview();
}

/** Inserts the note, or updates it if it exists. */
export async function saveNote(note: Note): Promise<void> {
  if (native) return invoke("save_note", { note });
  const data = readPreview();
  upsert(data.notes, note);
  writePreview(data);
}

/** Inserts the folder, or updates it if it exists. Rust refuses a folder inside itself. */
export async function saveFolder(folder: Folder): Promise<void> {
  if (native) return invoke("save_folder", { folder });
  const data = readPreview();
  upsert(data.folders, folder);
  writePreview(data);
}

/** Deletes a folder. Its subfolders and notes move up one level. */
export async function deleteFolder(id: string): Promise<void> {
  if (native) return invoke("delete_folder", { id });
  const data = readPreview();
  Object.assign(data, withoutFolder(data, id));
  writePreview(data);
}

/** Deletes a note for good. Only a note in the trash is deleted. */
export async function deleteNote(id: string): Promise<void> {
  if (native) return invoke("delete_note", { id });
  const data = readPreview();
  data.notes = data.notes.filter((n) => n.id !== id || !n.trashed);
  writePreview(data);
}

/** Adds the folders and notes of a backup that prepareBackup has checked and given new ids. */
export async function importBackup(data: Snapshot): Promise<void> {
  if (native) return invoke("import_backup", { data });
  const stored = readPreview();
  stored.folders.push(...data.folders);
  stored.notes.push(...data.notes);
  writePreview(stored);
}

/**
 * Reads Noot 1.x's NeDB files from %APPDATA%\Noot\Noot_save without changing them. Null when
 * they are not found, and always in the browser preview.
 */
export async function readLegacyNoot(): Promise<Record<string, string> | null> {
  if (!native) return null;
  return invoke<Record<string, string> | null>("read_legacy_noot");
}

/** Asks where to save a backup and saves it. Returns the path, or null if cancelled. */
export async function exportBackup(): Promise<string | null> {
  if (!native) notInPreview();
  return invoke<string | null>("export_backup");
}

/** Asks where to save the note as Markdown and saves it. Returns the path, or null if cancelled. */
export async function exportNote(id: string): Promise<string | null> {
  if (!native) notInPreview();
  return invoke<string | null>("export_note", { id });
}

/** Opens an http, https or mailto link in the default browser or mail app. */
export async function openLink(url: string): Promise<void> {
  if (!native) notInPreview();
  return invoke("open_link", { url });
}
