import { create } from "zustand";
import { cleanerApi, systemApi, type CleanerInfo } from "@/lib/ipc";

interface CleanersStore {
  list: CleanerInfo[];
  byId: Record<string, CleanerInfo>;
  /** Whether Ploof runs as administrator, which some cleaners need to clean. */
  elevated: boolean;
  load: () => Promise<void>;
}

/** What the backend says about each cleaner: its safety level and defaults. */
export const useCleaners = create<CleanersStore>((set) => ({
  list: [],
  byId: {},
  elevated: false,
  load: async () => {
    const [list, elevated] = await Promise.all([
      cleanerApi.list(),
      systemApi.isElevated().catch(() => false),
    ]);
    set({ list, elevated, byId: Object.fromEntries(list.map((c) => [c.id, c])) });
  },
}));
