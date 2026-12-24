import type { PersistStorage, StorageValue } from "zustand/middleware";
import { dbApi } from "./ipc";

/**
 * Zustand persist storage backed by the SQLite key/value table.
 * Serialization *and* the write are debounced per key, so typing into a large
 * editor doesn't stringify the whole workspace on every keystroke.
 */
const pending = new Map<
  string,
  { value: StorageValue<unknown>; timer: ReturnType<typeof setTimeout> }
>();
const DELAY = 400;

function write(key: string, value: StorageValue<unknown>) {
  return dbApi
    .kvSet(key, JSON.stringify(value))
    .catch((e) => console.error("persist failed", key, e));
}

export function sqliteStorage<S>(): PersistStorage<S> {
  return {
    getItem: async (key) => {
      const p = pending.get(key);
      if (p) return p.value as StorageValue<S>;
      try {
        const raw = await dbApi.kvGet(key);
        return raw ? (JSON.parse(raw) as StorageValue<S>) : null;
      } catch (e) {
        console.error("load failed", key, e);
        return null;
      }
    },
    setItem: (key, value) => {
      const p = pending.get(key);
      if (p) clearTimeout(p.timer);
      pending.set(key, {
        value,
        timer: setTimeout(() => {
          pending.delete(key);
          write(key, value);
        }, DELAY),
      });
    },
    removeItem: async (key) => {
      const p = pending.get(key);
      if (p) {
        clearTimeout(p.timer);
        pending.delete(key);
      }
      await dbApi.kvRemove(key);
    },
  };
}

/** Writes every pending value immediately (called before the window closes). */
export async function flushStorage() {
  const jobs: Promise<unknown>[] = [];
  for (const [key, p] of pending) {
    clearTimeout(p.timer);
    jobs.push(write(key, p.value));
  }
  pending.clear();
  await Promise.all(jobs);
}
