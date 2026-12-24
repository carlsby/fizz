import { create } from "zustand";
import { cleanerApi, type CleanerInfo } from "@/lib/ipc";

interface CleanersStore {
  list: CleanerInfo[];
  byId: Record<string, CleanerInfo>;
  load: () => Promise<void>;
}

/** What the backend says about each cleaner: its safety level and defaults. */
export const useCleaners = create<CleanersStore>((set) => ({
  list: [],
  byId: {},
  load: async () => {
    const list = await cleanerApi.list();
    set({ list, byId: Object.fromEntries(list.map((c) => [c.id, c])) });
  },
}));
