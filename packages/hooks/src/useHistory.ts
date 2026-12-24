import { useCallback, useEffect, useState } from "react";
import { history, type HistoryEntry } from "./ipc";

export interface HistoryOptions {
  /** How many entries to show. */
  limit?: number;
  /** When false, add() stores nothing. The app's history setting. */
  enabled?: boolean;
  /** How many entries of the kind to keep in the database. */
  keep?: number;
}

const listeners = new Map<string, Set<() => void>>();

/** The history list of one kind, kept in fizz-core's database. Lists of the same kind stay in step. */
export function useHistory<T = unknown>(
  kind: string,
  { limit = 50, enabled = true, keep }: HistoryOptions = {},
) {
  const [entries, setEntries] = useState<HistoryEntry<T>[]>([]);

  const reload = useCallback(() => {
    history
      .list<T>(kind, limit)
      .then(setEntries)
      .catch(() => setEntries([]));
  }, [kind, limit]);

  useEffect(() => {
    reload();
    const set = listeners.get(kind) ?? new Set();
    set.add(reload);
    listeners.set(kind, set);
    return () => {
      set.delete(reload);
    };
  }, [kind, reload]);

  const notify = useCallback(() => listeners.get(kind)?.forEach((fn) => fn()), [kind]);

  const add = useCallback(
    async (title: string, payload: T) => {
      if (!enabled) return;
      await history.add(kind, title, payload, keep);
      notify();
    },
    [kind, enabled, keep, notify],
  );

  const remove = useCallback(
    async (id: number) => {
      await history.delete(id);
      notify();
    },
    [notify],
  );
  const clear = useCallback(async () => {
    await history.clear(kind);
    notify();
  }, [kind, notify]);

  return { entries, add, remove, clear, reload };
}
