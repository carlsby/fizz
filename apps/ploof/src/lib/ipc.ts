/** Typed wrappers for every Rust command. Keep in sync with src-tauri/src/commands.rs. */
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export type Safety = "safe" | "checkFirst" | "youDecide";

export interface CleanerInfo {
  id: string;
  safety: Safety;
  skipsQuarantineByDefault: boolean;
  needsAdmin: boolean;
}

/**
 * How far a scan or a clean has come. While scanning `done` and `total` count items, and `total`
 * is null while the cleaner cannot know how many there are; while cleaning they count bytes.
 */
export interface ScanProgress {
  id: string;
  done: number;
  total: number | null;
}

/** Calls `handle` with the progress of every scan and clean. */
export const onScanProgress = (handle: (p: ScanProgress) => void): Promise<UnlistenFn> =>
  listen<ScanProgress>("cleaner-progress", (e) => handle(e.payload));

export interface Finding {
  path: string;
  scanRoot: string;
  bytes: number;
  /** What kind of thing it is, such as "node_modules" or "npm". */
  kind: string | null;
  /** The project a build folder belongs to. */
  project: string | null;
  /** When it, or its project, was last changed (ms since 1970). */
  lastUsed: number | null;
}

export interface ScanResult {
  id: string;
  bytes: number;
  count: number;
  /** The largest findings, largest first; or every finding, oldest first, for build folders. */
  items: Finding[];
}

export interface CleanResult {
  cleanId: number;
  done: number;
  bytes: number;
  quarantined: boolean;
  skipped: { path: string; reason: string }[];
}

export type ItemState = "moving" | "quarantined" | "restored" | "emptied" | "deleted" | "skipped";

export interface ItemRecord {
  id: number;
  originalPath: string;
  bytes: number;
  state: ItemState;
  reason: string | null;
  changedAt: number;
}

export interface CleanRecord {
  id: number;
  category: string;
  startedAt: number;
  items: ItemRecord[];
}

export type EmptyWhat =
  { kind: "all" } | { kind: "clean"; id: number } | { kind: "items"; ids: number[] };

export interface EmptyResult {
  freed: number;
  /** Items that stay in quarantine, for example because they are in use. */
  left: { path: string; reason: string }[];
}

/** Listens for `[done, total]` bytes while the quarantine is emptied. */
export const onEmptyProgress = (
  handle: (done: number, total: number) => void,
): Promise<UnlistenFn> =>
  listen<[number, number]>("quarantine-progress", (e) => handle(e.payload[0], e.payload[1]));

export type KeepFor =
  { kind: "immediately" } | { kind: "days"; days: number } | { kind: "upTo"; bytes: number };

export interface Drive {
  root: string;
  total: number;
  free: number;
}

/** The error every command rejects with. */
export interface AppError {
  kind: string;
  message: string;
}

export const cleanerApi = {
  list: () => invoke<CleanerInfo[]>("cleaners_list"),
  scan: (id: string, projectRoots?: string[]) =>
    invoke<ScanResult>("cleaner_scan", { id, projectRoots }),
  clean: (id: string, skipQuarantine: boolean, exclude: string[]) =>
    invoke<CleanResult>("cleaner_clean", { id, skipQuarantine, exclude }),
};

export const quarantineApi = {
  size: () => invoke<number>("quarantine_size"),
  cleans: (limit?: number) => invoke<CleanRecord[]>("quarantine_cleans", { limit }),
  restore: (itemId: number) => invoke<void>("quarantine_restore", { itemId }),
  empty: (what: EmptyWhat) => invoke<EmptyResult>("quarantine_empty", { what }),
  expire: (keep: KeepFor) => invoke<number>("quarantine_expire", { keep }),
};

export const systemApi = {
  drives: () => invoke<Drive[]>("drives_list"),
  defaultProjectRoots: () => invoke<string[]>("default_project_roots"),
  isElevated: () => invoke<boolean>("is_elevated"),
  restartAsAdmin: () => invoke<void>("restart_as_admin"),
  appInfo: () => invoke<{ version: string; dataDir: string }>("app_info"),
  openDataDir: () => invoke<void>("open_data_dir"),
  openLink: (url: string) => invoke<void>("open_link", { url }),
};

export type Launcher = "steam" | "epic" | "battleNet" | "curseForge";

export interface Game {
  launcher: Launcher;
  id: string;
  name: string;
  path: string;
  bytes: number;
  /** When it was last played (ms since 1970); 0 means never, null that the launcher does not say. */
  lastPlayed: number | null;
}

export const gamesApi = {
  list: () => invoke<Game[]>("games_list"),
  uninstall: (launcher: Launcher, id: string) => invoke<void>("game_uninstall", { launcher, id }),
  openFolder: (launcher: Launcher, id: string) =>
    invoke<void>("game_open_folder", { launcher, id }),
};

/** The message of an error from a command, or of any other error. */
export function errorMessage(e: unknown): string {
  if (typeof e === "string") return e;
  if (e && typeof e === "object" && "message" in e) return String((e as AppError).message);
  return String(e);
}
