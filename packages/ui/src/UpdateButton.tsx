import { Download } from "lucide-react";
import { t } from "./text";

export interface UpdateButtonProps {
  status: "idle" | "available" | "installing" | "error";
  version?: string;
  /** From 0 to 1 while downloading. */
  progress?: number;
  error?: string;
  install: () => Promise<void>;
}

/** A status bar button that shows when a new version is out, and installs it on click. */
export function UpdateButton({ status, version, progress, error, install }: UpdateButtonProps) {
  if (status === "idle" || !version) return null;
  const label =
    status === "installing"
      ? t("Updating… {percent}%").replace("{percent}", String(Math.round((progress ?? 0) * 100)))
      : status === "error"
        ? t("Update failed. Try again")
        : t("Update to {version}").replace("{version}", version);
  return (
    <button
      className="flex h-full items-center gap-1.5 px-2 text-accent hover:bg-hover disabled:opacity-70"
      disabled={status === "installing"}
      title={error ?? t("Downloads the new version and restarts the app.")}
      onClick={() => void install()}
    >
      <Download size={12} /> {label}
    </button>
  );
}
