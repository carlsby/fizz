import { create } from "zustand";
import { persist } from "zustand/middleware";
import { sqliteStorage } from "@fizz/hooks";

export type Area = "overview" | "clean" | "developer" | "games" | "quarantine" | "settings";

interface Workspace {
  area: Area;
  sidebarOpen: boolean;
  go: (area: Area) => void;
  toggleSidebar: () => void;
}

export const useWorkspace = create<Workspace>()(
  persist(
    (set) => ({
      area: "overview",
      sidebarOpen: true,
      go: (area) => set({ area }),
      toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
    }),
    { name: "ploof.workspace", storage: sqliteStorage(), skipHydration: true },
  ),
);
