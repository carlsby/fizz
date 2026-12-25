import { applyTheme, installThemeListeners } from "./theme";
import { onScanProgress, quarantineApi } from "@/lib/ipc";
import { useCleaners } from "@/stores/cleaners";
import { useQuarantine } from "@/stores/quarantine";
import { useScans } from "@/stores/scans";
import { useSettings } from "@/stores/settings";
import { useWorkspace } from "@/stores/workspace";

const HOUR = 60 * 60 * 1000;

/** Restores saved state before the first render, and empties expired quarantine items. */
export async function bootstrap() {
  await Promise.all([useSettings.persist.rehydrate(), useWorkspace.persist.rehydrate()]);
  applyTheme();
  installThemeListeners();
  await useCleaners.getState().load();
  await onScanProgress((p) => useScans.getState().progress(p));
  await expire();
  setInterval(() => void expire(), HOUR);
}

/** Empties what has been in quarantine longer than the user keeps it. */
export async function expire() {
  const freed = await quarantineApi.expire(useSettings.getState().keep).catch(() => 0);
  if (freed > 0) await useQuarantine.getState().changed();
  else await useQuarantine.getState().refresh();
}
