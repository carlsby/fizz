import { useCallback, useEffect, useState } from "react";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";

/** How often a running app looks for a new version. */
const EVERY = 6 * 60 * 60 * 1000;

export type UpdateStatus = "idle" | "available" | "installing" | "error";

export interface UpdateState {
  status: UpdateStatus;
  /** The new version, when one is available. */
  version?: string;
  /** How much of the update has been downloaded, from 0 to 1, while installing. */
  progress?: number;
  error?: string;
  /** Downloads and installs the update, then restarts the app. */
  install: () => Promise<void>;
}

/**
 * Looks for a new version of the app at start-up and every six hours while `enabled`. Nothing is
 * downloaded until `install` is called. A failed check, for example when offline, is ignored and
 * tried again later.
 */
export function useUpdate(enabled: boolean): UpdateState {
  const [update, setUpdate] = useState<Update | null>(null);
  const [status, setStatus] = useState<UpdateStatus>("idle");
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    const look = async () => {
      try {
        const found = await check();
        if (stopped || !found) return;
        setUpdate(found);
        setStatus((s) => (s === "installing" ? s : "available"));
      } catch {
        // Offline or no release yet: try again at the next check.
      }
    };
    void look();
    const timer = setInterval(() => void look(), EVERY);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [enabled]);

  const install = useCallback(async () => {
    if (!update) return;
    setStatus("installing");
    setError(undefined);
    let total = 0;
    let done = 0;
    try {
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") total = event.data.contentLength ?? 0;
        if (event.event === "Progress") {
          done += event.data.chunkLength;
          if (total > 0) setProgress(Math.min(1, done / total));
        }
      });
      await relaunch();
    } catch (e) {
      setStatus("error");
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [update]);

  return {
    status: enabled ? status : "idle",
    version: update?.version,
    progress,
    error,
    install,
  };
}
