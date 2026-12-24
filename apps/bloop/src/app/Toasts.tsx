import { AlertTriangle, Check, Info, X } from "lucide-react";
import { useToasts } from "@/stores/toast";

export function Toasts() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="pointer-events-none fixed bottom-9 right-4 z-[95] flex flex-col items-end gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex max-w-[420px] items-start gap-2.5 rounded-[8px] border border-line bg-raised px-3 py-2.5 text-[12.5px] shadow-[var(--shadow-pop)]"
        >
          {t.kind === "ok" ? (
            <Check size={15} className="mt-px text-ok" />
          ) : t.kind === "error" ? (
            <AlertTriangle size={15} className="mt-px text-danger" />
          ) : (
            <Info size={15} className="mt-px text-info" />
          )}
          <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{t.message}</span>
          <button className="icon-btn -my-1 h-6 w-6" onClick={() => dismiss(t.id)}>
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}
