import { create } from "zustand";
import { uid } from "@/lib/utils";

export interface Toast {
  id: string;
  kind: "info" | "ok" | "error";
  message: string;
}

interface ToastStore {
  toasts: Toast[];
  push: (kind: Toast["kind"], message: string) => void;
  dismiss: (id: string) => void;
}

export const useToasts = create<ToastStore>((set) => ({
  toasts: [],
  push: (kind, message) => {
    const id = uid();
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, message }] }));
    setTimeout(
      () => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
      kind === "error" ? 6000 : 2600,
    );
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export const toast = {
  ok: (m: string) => useToasts.getState().push("ok", m),
  info: (m: string) => useToasts.getState().push("info", m),
  error: (m: string) => useToasts.getState().push("error", m),
};
