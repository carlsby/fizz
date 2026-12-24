// Folders are stored as a flat list where each one may point at a parent.
// A folder whose parent is missing counts as a top-level folder.

const parentOf = (folders) => {
  const byId = new Map(folders.map((f) => [f.id, f]));
  return (folder) => byId.get(folder?.parent_id) || null;
};

// The folder and everything above it, outermost first.
export function folderPath(folders, id) {
  const parent = parentOf(folders);
  const path = [];
  let folder = folders.find((f) => f.id === id);
  while (folder && !path.includes(folder)) {
    path.unshift(folder);
    folder = parent(folder);
  }
  return path;
}

// Every folder in display order: [{ folder, depth, hasChildren }].
// Folders inside a collapsed folder are left out.
export function folderTree(folders, collapsed = new Set()) {
  const parent = parentOf(folders);
  const children = new Map();
  for (const folder of folders) {
    const key = parent(folder)?.id ?? null;
    children.set(key, [...(children.get(key) || []), folder]);
  }
  const rows = [];
  const visit = (id, depth) => {
    for (const folder of children.get(id) || []) {
      rows.push({ folder, depth, hasChildren: children.has(folder.id) });
      if (!collapsed.has(folder.id)) visit(folder.id, depth + 1);
    }
  };
  visit(null, 0);
  return rows;
}

// The ids of the folder itself and all folders below it.
export function folderFamily(folders, id) {
  const family = new Set([id]);
  // A set can grow while it is iterated, so this reaches every level.
  for (const current of family)
    for (const folder of folders) if (folder.parent_id === current) family.add(folder.id);
  return family;
}

export function hasFolderCycle(folders) {
  const parent = parentOf(folders);
  const safe = new Set();
  for (const start of folders) {
    const trail = new Set();
    for (let f = start; f && !safe.has(f.id); f = parent(f)) {
      if (trail.has(f.id)) return true;
      trail.add(f.id);
    }
    for (const id of trail) safe.add(id);
  }
  return false;
}

// Removes a folder the same way the database does: its contents move up one level.
export function withoutFolder({ folders, notes, ...rest }, id) {
  const up = folders.find((f) => f.id === id)?.parent_id ?? null;
  return {
    ...rest,
    folders: folders
      .filter((f) => f.id !== id)
      .map((f) => (f.parent_id === id ? { ...f, parent_id: up } : f)),
    notes: notes.map((n) => (n.folder_id === id ? { ...n, folder_id: up } : n)),
  };
}
