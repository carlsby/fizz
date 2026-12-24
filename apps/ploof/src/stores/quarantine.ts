import { create } from "zustand";
import { quarantineApi } from "@/lib/ipc";

interface QuarantineStore {
  /** Bytes in quarantine, or null before the first refresh. */
  bytes: number | null;
  /** Bumped whenever the quarantine changes, so views showing it reload. */
  version: number;
  refresh: () => Promise<void>;
  changed: () => Promise<void>;
}

export const useQuarantine = create<QuarantineStore>((set, get) => ({
  bytes: null,
  version: 0,
  refresh: async () => {
    const bytes = await quarantineApi.size().catch(() => get().bytes);
    set({ bytes });
  },
  changed: async () => {
    set((s) => ({ version: s.version + 1 }));
    await get().refresh();
  },
}));
