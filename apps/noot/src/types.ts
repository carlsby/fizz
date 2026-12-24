/**
 * Noot's data, as the Rust side (src-tauri/src/lib.rs) stores and sends it. The field names
 * follow the Rust structs and the SQLite columns, so they are snake_case.
 */

/** A folder. Folders form a tree through parent_id. */
export interface Folder {
  id: string;
  name: string;
  /** The folder this one is in, or null at the top level. Missing in backups from Noot 2.0.0. */
  parent_id: string | null;
}

export interface Note {
  id: string;
  title: string;
  /** The note as Markdown. */
  body: string;
  folder_id: string | null;
  favorite: boolean;
  /** A trashed note stays in the database until it is deleted from the trash. */
  trashed: boolean;
  /** Milliseconds since 1970. */
  created_at: number;
  updated_at: number;
}

/** Everything Noot stores: what get_snapshot returns. */
export interface Snapshot {
  version: 2;
  folders: Folder[];
  notes: Note[];
}

/** A backup file has the same shape as a snapshot. */
export type Backup = Snapshot;

/** The lists in the sidebar. A folder's id also works as a view. */
export type BuiltInView = "all" | "favorites" | "recent" | "trash";
export type View = BuiltInView | (string & {});

/** Where you were when Noot closed, kept in localStorage. Every field may be missing or stale. */
export interface StoredPlace {
  view?: View;
  note?: string | null;
  editor?: boolean;
  scroll?: number;
}

/** A stored place checked against the current data. */
export interface Place {
  view: View;
  note: string | null;
  editor: boolean;
  scroll: number;
}

export type Theme = "light" | "dark";

export type SortOrder = "updated" | "created" | "title";

/** The settings kept in localStorage. */
export interface Settings {
  theme: Theme;
  /** Editor font size in pixels, 14–20. */
  fontSize: number;
}

export type ToastKind = "success" | "info" | "error";

/** Shows a short message at the bottom of the window. */
export type Notify = (message: string, kind?: ToastKind) => void;
