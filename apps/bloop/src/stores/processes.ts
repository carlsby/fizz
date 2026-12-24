import { create } from "zustand";

/** Tracks running background processes so the status bar can show them. */
interface ProcState {
  running: Record<number, { label: string; env: string; startedAt: number }>;
  add: (id: number, label: string, env: string) => void;
  remove: (id: number) => void;
}

export const useProcesses = create<ProcState>((set) => ({
  running: {},
  add: (id, label, env) =>
    set((s) => ({ running: { ...s.running, [id]: { label, env, startedAt: Date.now() } } })),
  remove: (id) =>
    set((s) => {
      const r = { ...s.running };
      delete r[id];
      return { running: r };
    }),
}));
