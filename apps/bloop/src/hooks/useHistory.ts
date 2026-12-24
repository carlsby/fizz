import { useCallback, useEffect, useState } from "react";
import { dbApi, type HistoryEntry } from "@/lib/ipc";
import { useSettings } from "@/stores/settings";

const listeners = new Map<string, Set<() => void>>();

/** Local history list for a tool kind, backed by SQLite. */
export function useHistory<T = unknown>(kind: string, limit = 50) {
  const [entries, setEntries] = useState<HistoryEntry<T>[]>([]);
  const enabled = useSettings((s) => s.historyEnabled);
  const keep = useSettings((s) => s.historyLimit);

  const reload = useCallback(() => {
    dbApi.historyList<T>(kind, limit).then(setEntries).catch(() => setEntries([]));
  }, [kind, limit]);

  useEffect(() => {
    reload();
    const set = listeners.get(kind) ?? new Set();
    set.add(reload);
    listeners.set(kind, set);
    return () => { set.delete(reload); };
  }, [kind, reload]);

  const notify = () => listeners.get(kind)?.forEach((fn) => fn());

  const add = useCallback(async (title: string, payload: T) => {
    if (!enabled) return;
    await dbApi.historyAdd(kind, title, payload, keep);
    notify();
  }, [kind, enabled, keep]); // eslint-disable-line react-hooks/exhaustive-deps

  const remove = useCallback(async (id: number) => { await dbApi.historyDelete(id); notify(); }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const clear = useCallback(async () => { await dbApi.historyClear(kind); notify(); }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps

  return { entries, add, remove, clear, reload };
}
