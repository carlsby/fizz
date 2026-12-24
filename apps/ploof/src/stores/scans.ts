import { create } from "zustand";
import { cleanerApi, errorMessage, type CleanResult, type ScanResult } from "@/lib/ipc";
import { useQuarantine } from "./quarantine";
import { useSettings } from "./settings";
import { useCleaners } from "./cleaners";

export type ScanStatus = "idle" | "scanning" | "scanned" | "cleaning" | "cleaned" | "error";

export interface ScanState {
  status: ScanStatus;
  result?: ScanResult;
  /** Paths the user unticked in the preview. */
  excluded: string[];
  cleaned?: CleanResult;
  error?: string;
}

interface ScansStore {
  byId: Record<string, ScanState>;
  scan: (id: string) => Promise<void>;
  toggle: (id: string, path: string) => void;
  clean: (id: string) => Promise<CleanResult | undefined>;
  reset: (id: string) => void;
}

const EMPTY: ScanState = { status: "idle", excluded: [] };

/** Whether a cleaner skips quarantine, by the user's choice or the cleaner's default. */
export function skipsQuarantine(id: string): boolean {
  const choice = useSettings.getState().skipQuarantine[id];
  if (choice !== undefined) return choice;
  return useCleaners.getState().byId[id]?.skipsQuarantineByDefault ?? false;
}

export const useScans = create<ScansStore>((set, get) => {
  const patch = (id: string, next: Partial<ScanState>) =>
    set((s) => ({ byId: { ...s.byId, [id]: { ...(s.byId[id] ?? EMPTY), ...next } } }));

  return {
    byId: {},
    scan: async (id) => {
      patch(id, { status: "scanning", error: undefined, cleaned: undefined, excluded: [] });
      try {
        patch(id, { status: "scanned", result: await cleanerApi.scan(id) });
      } catch (e) {
        patch(id, { status: "error", error: errorMessage(e) });
      }
    },
    toggle: (id, path) => {
      const excluded = get().byId[id]?.excluded ?? [];
      patch(id, {
        excluded: excluded.includes(path)
          ? excluded.filter((p) => p !== path)
          : [...excluded, path],
      });
    },
    clean: async (id) => {
      const state = get().byId[id];
      if (!state?.result) return;
      patch(id, { status: "cleaning" });
      try {
        const cleaned = await cleanerApi.clean(id, skipsQuarantine(id), state.excluded);
        patch(id, { status: "cleaned", cleaned, result: undefined, excluded: [] });
        await useQuarantine.getState().changed();
        return cleaned;
      } catch (e) {
        patch(id, { status: "error", error: errorMessage(e) });
      }
    },
    reset: (id) => patch(id, EMPTY),
  };
});

/** The bytes a scan would free, leaving out what the user unticked. */
export function selectedBytes(state: ScanState | undefined): number {
  if (!state?.result) return 0;
  const excluded = new Set(state.excluded);
  const unticked = state.result.largest
    .filter((f) => excluded.has(f.path))
    .reduce((sum, f) => sum + f.bytes, 0);
  return state.result.bytes - unticked;
}
