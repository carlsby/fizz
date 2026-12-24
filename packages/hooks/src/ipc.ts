import { invoke } from "@tauri-apps/api/core";

/*
 * fizz-core's key/value state and history. Each app registers these commands under the same
 * names, so the code here works in every app.
 */

export interface HistoryEntry<T = unknown> {
  id: number;
  kind: string;
  title: string;
  payload: T;
  createdAt: number;
}

export const kv = {
  get: (key: string) => invoke<string | null>("kv_get", { key }),
  set: (key: string, value: string) => invoke<void>("kv_set", { key, value }),
  remove: (key: string) => invoke<void>("kv_remove", { key }),
};

export const history = {
  /** Adds an entry, keeping the newest `keep` of its kind. Returns its id. */
  add: (kind: string, title: string, payload: unknown, keep?: number) =>
    invoke<number>("history_add", { kind, title, payload, keep }),
  /** The newest entries first, of one kind or of all. */
  list: <T = unknown>(kind?: string, limit?: number) =>
    invoke<HistoryEntry<T>[]>("history_list", { kind, limit }),
  delete: (id: number) => invoke<void>("history_delete", { id }),
  /** Removes the entries of one kind, or all of them. Returns how many were removed. */
  clear: (kind?: string) => invoke<number>("history_clear", { kind }),
  /** The number of entries of each kind. */
  stats: () => invoke<[string, number][]>("history_stats"),
};
