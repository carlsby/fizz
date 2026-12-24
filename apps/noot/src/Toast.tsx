import { Check, CircleAlert, Info, X } from "lucide-react";
import { IconButton } from "./IconButton";
import type { ToastKind } from "./types";
import { t } from "./i18n";

export interface ToastMessage {
  message: string;
  kind: ToastKind;
  /** Changes for every message, so the same text shown twice still animates in again. */
  id: number;
}

/** A short message at the bottom of the window. */
export function Toast({ toast, onClose }: { toast: ToastMessage; onClose: () => void }) {
  return (
    <div className={`toast ${toast.kind}`} role={toast.kind === "error" ? "alert" : "status"}>
      {toast.kind === "error" ? (
        <CircleAlert size={16} />
      ) : toast.kind === "info" ? (
        <Info size={16} />
      ) : (
        <Check size={16} />
      )}
      <span>{toast.message}</span>
      <IconButton icon={X} label={t("Close message")} onClick={onClose} />
    </div>
  );
}
