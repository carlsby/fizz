/** Typed wrappers for every Rust command. Keep in sync with src-tauri/src/commands.rs. */
import { invoke } from "@tauri-apps/api/core";

export type Safety = "safe" | "checkFirst" | "youDecide";

export interface CleanerInfo {
  id: string;
  safety: Safety;
  skipsQuarantineByDefault: boolean;
  needsAdmin: boolean;
}

export interface Finding {
  path: string;
  scanRoot: string;
  bytes: number;
}

export interface ScanResult {
  id: string;
  bytes: number;
  count: number;
  /** The largest findings, largest first. */
  largest: Finding[];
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
  scan: (id: string) => invoke<ScanResult>("cleaner_scan", { id }),
  clean: (id: string, skipQuarantine: boolean, exclude: string[]) =>
    invoke<CleanResult>("cleaner_clean", { id, skipQuarantine, exclude }),
};

export const quarantineApi = {
  size: () => invoke<number>("quarantine_size"),
  cleans: (limit?: number) => invoke<CleanRecord[]>("quarantine_cleans", { limit }),
  restore: (itemId: number) => invoke<void>("quarantine_restore", { itemId }),
  empty: (what: EmptyWhat) => invoke<number>("quarantine_empty", { what }),
  expire: (keep: KeepFor) => invoke<number>("quarantine_expire", { keep }),
};

export const systemApi = {
  drives: () => invoke<Drive[]>("drives_list"),
  appInfo: () => invoke<{ version: string; dataDir: string }>("app_info"),
  openDataDir: () => invoke<void>("open_data_dir"),
  openLink: (url: string) => invoke<void>("open_link", { url }),
};

/** The message of an error from a command, or of any other error. */
export function errorMessage(e: unknown): string {
  if (typeof e === "string") return e;
  if (e && typeof e === "object" && "message" in e) return String((e as AppError).message);
  return String(e);
}
