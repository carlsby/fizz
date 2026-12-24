import { create } from "zustand";
import { persist } from "zustand/middleware";
import { sqliteStorage } from "@/lib/storage";
import { uid } from "@/lib/utils";

export interface Tab {
  id: string;
  toolId: string;
}

interface WorkspaceState {
  tabs: Tab[];
  activeTabId: string | null;
  closedTabs: Tab[];
  sidebarWidth: number;
  sidebarCollapsed: boolean;
  collapsedGroups: string[];
  favorites: string[];
  terminalOpen: boolean;
  terminalHeight: number;
  /** Per-tab tool state (inputs, editor contents...). */
  tabState: Record<string, Record<string, unknown>>;

  openTool: (
    toolId: string,
    opts?: { newTab?: boolean; state?: Record<string, unknown> },
  ) => string;
  closeTab: (id: string) => void;
  closeOthers: (id: string) => void;
  reopenTab: () => void;
  activate: (id: string) => void;
  cycle: (dir: 1 | -1) => void;
  moveTab: (from: number, to: number) => void;
  toggleFavorite: (toolId: string) => void;
  setTabState: (tabId: string, key: string, value: unknown) => void;
  setSidebarWidth: (w: number) => void;
  toggleSidebar: () => void;
  toggleGroup: (g: string) => void;
  setTerminal: (open: boolean, height?: number) => void;
}

export const useWorkspace = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      tabs: [],
      activeTabId: null,
      closedTabs: [],
      sidebarWidth: 232,
      sidebarCollapsed: false,
      collapsedGroups: [],
      favorites: ["dns", "whois", "lan"],
      terminalOpen: false,
      terminalHeight: 260,
      tabState: {},

      openTool: (toolId, opts) => {
        const { tabs } = get();
        const existing = !opts?.newTab && tabs.find((t) => t.toolId === toolId);
        if (existing) {
          set((s) => ({
            activeTabId: existing.id,
            tabState: opts?.state
              ? { ...s.tabState, [existing.id]: { ...s.tabState[existing.id], ...opts.state } }
              : s.tabState,
          }));
          return existing.id;
        }
        const tab: Tab = { id: uid("t_"), toolId };
        set((s) => {
          const idx = s.tabs.findIndex((t) => t.id === s.activeTabId);
          const next = [...s.tabs];
          next.splice(idx + 1, 0, tab);
          return {
            tabs: next,
            activeTabId: tab.id,
            tabState: opts?.state ? { ...s.tabState, [tab.id]: opts.state } : s.tabState,
          };
        });
        return tab.id;
      },
      closeTab: (id) =>
        set((s) => {
          const idx = s.tabs.findIndex((t) => t.id === id);
          if (idx < 0) return s;
          const tabs = s.tabs.filter((t) => t.id !== id);
          const closed = s.tabs[idx];
          if (!closed) return s;
          let activeTabId = s.activeTabId;
          if (activeTabId === id) activeTabId = tabs[Math.min(idx, tabs.length - 1)]?.id ?? null;
          const tabState = { ...s.tabState };
          // Keep closed tab state briefly so "reopen closed tab" restores it.
          const closedTabs = [closed, ...s.closedTabs].slice(0, 10);
          for (const k of Object.keys(tabState)) {
            if (!tabs.some((t) => t.id === k) && !closedTabs.some((t) => t.id === k))
              delete tabState[k];
          }
          return { tabs, activeTabId, closedTabs, tabState };
        }),
      closeOthers: (id) =>
        set((s) => ({
          tabs: s.tabs.filter((t) => t.id === id),
          activeTabId: id,
          tabState: { [id]: s.tabState[id] ?? {} },
        })),
      reopenTab: () =>
        set((s) => {
          const [tab, ...rest] = s.closedTabs;
          if (!tab) return s;
          return { tabs: [...s.tabs, tab], activeTabId: tab.id, closedTabs: rest };
        }),
      activate: (id) => set({ activeTabId: id }),
      cycle: (dir) =>
        set((s) => {
          if (!s.tabs.length) return s;
          const idx = s.tabs.findIndex((t) => t.id === s.activeTabId);
          const next = (idx + dir + s.tabs.length) % s.tabs.length;
          const tab = s.tabs[next];
          return tab ? { activeTabId: tab.id } : s;
        }),
      moveTab: (from, to) =>
        set((s) => {
          const tabs = [...s.tabs];
          const [t] = tabs.splice(from, 1);
          if (!t) return s;
          tabs.splice(to, 0, t);
          return { tabs };
        }),
      toggleFavorite: (toolId) =>
        set((s) => ({
          favorites: s.favorites.includes(toolId)
            ? s.favorites.filter((f) => f !== toolId)
            : [...s.favorites, toolId],
        })),
      setTabState: (tabId, key, value) =>
        set((s) => ({
          tabState: { ...s.tabState, [tabId]: { ...s.tabState[tabId], [key]: value } },
        })),
      setSidebarWidth: (w) => set({ sidebarWidth: Math.round(Math.min(420, Math.max(180, w))) }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      toggleGroup: (g) =>
        set((s) => ({
          collapsedGroups: s.collapsedGroups.includes(g)
            ? s.collapsedGroups.filter((x) => x !== g)
            : [...s.collapsedGroups, g],
        })),
      setTerminal: (open, height) =>
        set((s) => ({ terminalOpen: open, terminalHeight: height ?? s.terminalHeight })),
    }),
    {
      name: "bloop.workspace",
      version: 1,
      storage: sqliteStorage(),
      skipHydration: true,
      partialize: (s) => ({
        tabs: s.tabs,
        activeTabId: s.activeTabId,
        sidebarWidth: s.sidebarWidth,
        sidebarCollapsed: s.sidebarCollapsed,
        collapsedGroups: s.collapsedGroups,
        favorites: s.favorites,
        terminalOpen: s.terminalOpen,
        terminalHeight: s.terminalHeight,
        tabState: s.tabState,
      }),
    },
  ),
);
