// Folders are stored as a flat list where each one may point at a parent.
// A folder whose parent is missing counts as a top-level folder.

import type { Folder, Note } from "./types";

/** A row in the folder list: the folder, how deep it is and whether it has subfolders. */
export interface FolderRow {
  folder: Folder;
  depth: number;
  hasChildren: boolean;
}

const parentOf = (folders: Folder[]) => {
  const byId = new Map(folders.map((f) => [f.id, f]));
  return (folder: Folder | null | undefined): Folder | null =>
    (folder?.parent_id != null && byId.get(folder.parent_id)) || null;
};

// The folder and everything above it, outermost first.
export function folderPath(folders: Folder[], id: string | null | undefined): Folder[] {
  const parent = parentOf(folders);
  const path: Folder[] = [];
  let folder: Folder | null | undefined = folders.find((f) => f.id === id);
  while (folder && !path.includes(folder)) {
    path.unshift(folder);
    folder = parent(folder);
  }
  return path;
}

// Every folder in display order: [{ folder, depth, hasChildren }].
// Folders inside a collapsed folder are left out.
export function folderTree(folders: Folder[], collapsed: Set<string> = new Set()): FolderRow[] {
  const parent = parentOf(folders);
  const children = new Map<string | null, Folder[]>();
  for (const folder of folders) {
    const key = parent(folder)?.id ?? null;
    children.set(key, [...(children.get(key) || []), folder]);
  }
  const rows: FolderRow[] = [];
  const visit = (id: string | null, depth: number) => {
    for (const folder of children.get(id) || []) {
      rows.push({ folder, depth, hasChildren: children.has(folder.id) });
      if (!collapsed.has(folder.id)) visit(folder.id, depth + 1);
    }
  };
  visit(null, 0);
  return rows;
}

// The ids of the folder itself and all folders below it.
export function folderFamily(folders: Folder[], id: string): Set<string> {
  const family = new Set([id]);
  // A set can grow while it is iterated, so this reaches every level.
  for (const current of family)
    for (const folder of folders) if (folder.parent_id === current) family.add(folder.id);
  return family;
}

export function hasFolderCycle(folders: Folder[]): boolean {
  const parent = parentOf(folders);
  const safe = new Set<string>();
  for (const start of folders) {
    const trail = new Set<string>();
    for (let f: Folder | null = start; f && !safe.has(f.id); f = parent(f)) {
      if (trail.has(f.id)) return true;
      trail.add(f.id);
    }
    for (const id of trail) safe.add(id);
  }
  return false;
}

// Removes a folder the same way the database does: its contents move up one level.
export function withoutFolder<T extends { folders: Folder[]; notes: Note[] }>(
  { folders, notes, ...rest }: T,
  id: string,
): T {
  const up = folders.find((f) => f.id === id)?.parent_id ?? null;
  // TypeScript sees { ...rest } as T without folders and notes, which are put back right after.
  return {
    ...rest,
    folders: folders
      .filter((f) => f.id !== id)
      .map((f) => (f.parent_id === id ? { ...f, parent_id: up } : f)),
    notes: notes.map((n) => (n.folder_id === id ? { ...n, folder_id: up } : n)),
  } as T;
}
