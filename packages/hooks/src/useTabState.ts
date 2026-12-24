import { useCallback } from "react";

/** The part of an app's workspace store that holds each tab's state. */
export interface TabStateSlice {
  tabState: Record<string, Record<string, unknown> | undefined>;
  setTabState: (tabId: string, key: string, value: unknown) => void;
}

/** A Zustand store hook with a tab state slice. */
export interface TabStateStore {
  <U>(selector: (state: TabStateSlice) => U): U;
  getState: () => TabStateSlice;
}

/**
 * Makes a useTabState hook for the app's workspace store. The state belongs to a tab and lasts
 * as long as the store does, so a persisted store keeps it across restarts. Values must be
 * JSON-serialisable.
 */
export function createTabState(useStore: TabStateStore) {
  return function useTabState<T>(
    tabId: string,
    key: string,
    initial: T,
  ): [T, (v: T | ((prev: T) => T)) => void] {
    const value = useStore((s) => s.tabState[tabId]?.[key]) as T | undefined;
    const setTabState = useStore((s) => s.setTabState);
    const set = useCallback(
      (v: T | ((prev: T) => T)) => {
        const prev = (useStore.getState().tabState[tabId]?.[key] as T | undefined) ?? initial;
        const next = typeof v === "function" ? (v as (p: T) => T)(prev) : v;
        setTabState(tabId, key, next);
      },
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [tabId, key, setTabState],
    );
    return [value === undefined ? initial : value, set];
  };
}
