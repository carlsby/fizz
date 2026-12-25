import { create } from "zustand";
import { toast } from "@fizz/ui";
import { t } from "@/i18n";
import { formatBytes } from "@/lib/format";
import { errorMessage, onEmptyProgress, quarantineApi, type EmptyWhat } from "@/lib/ipc";

interface QuarantineStore {
  /** Bytes in quarantine, or null before the first refresh. */
  bytes: number | null;
  /** Bumped whenever the quarantine changes, so views showing it reload. */
  version: number;
  /** While emptying: how many of the bytes are handled so far. */
  emptying: { done: number; total: number } | null;
  refresh: () => Promise<void>;
  changed: () => Promise<void>;
  /** Empties the quarantine, showing progress while it runs and what it did when done. */
  empty: (what: EmptyWhat) => Promise<void>;
}

export const useQuarantine = create<QuarantineStore>((set, get) => ({
  bytes: null,
  version: 0,
  emptying: null,
  refresh: async () => {
    const bytes = await quarantineApi.size().catch(() => get().bytes);
    set({ bytes });
  },
  changed: async () => {
    set((s) => ({ version: s.version + 1 }));
    await get().refresh();
  },
  empty: async (what) => {
    if (get().emptying) return;
    set({ emptying: { done: 0, total: 0 } });
    const stop = await onEmptyProgress((done, total) => set({ emptying: { done, total } }));
    try {
      const { freed, left } = await quarantineApi.empty(what);
      toast.ok(t("Freed {size}.", { size: formatBytes(freed) }));
      if (left.length > 0) {
        toast.info(
          left.length === 1
            ? t(
                "1 item stays in quarantine because it could not be removed, for example because it is in use.",
              )
            : t(
                "{n} items stay in quarantine because they could not be removed, for example because they are in use.",
                {
                  n: left.length,
                },
              ),
        );
      }
    } catch (e) {
      toast.error(t(errorMessage(e)));
    } finally {
      stop();
      set({ emptying: null });
      await get().changed();
    }
  },
}));
