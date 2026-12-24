import { useCallback } from "react";
import { useWorkspace } from "@/stores/workspace";

/**
 * State that belongs to a tab and survives tab switches and app restarts.
 * Values must be JSON-serializable.
 */
export function useTabState<T>(
  tabId: string,
  key: string,
  initial: T,
): [T, (v: T | ((prev: T) => T)) => void] {
  const value = useWorkspace((s) => s.tabState[tabId]?.[key]) as T | undefined;
  const setTabState = useWorkspace((s) => s.setTabState);
  const set = useCallback(
    (v: T | ((prev: T) => T)) => {
      const prev = (useWorkspace.getState().tabState[tabId]?.[key] as T | undefined) ?? initial;
      const next = typeof v === "function" ? (v as (p: T) => T)(prev) : v;
      setTabState(tabId, key, next);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tabId, key, setTabState],
  );
  return [value === undefined ? initial : value, set];
}
