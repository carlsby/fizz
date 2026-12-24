import { History, Trash2, X } from "lucide-react";
import type { ReactNode } from "react";
import { SplitPane } from "@fizz/ui";
import type { useHistory } from "@/hooks/useHistory";
import { useTabState } from "@/hooks/useTabState";
import type { HistoryEntry } from "@/lib/ipc";
import { relativeTime } from "@/lib/utils";
import { t } from "@/i18n";

type History<T> = ReturnType<typeof useHistory<T>>;

/** Header button that brings the history pane back after it was hidden. */
export function HistoryButton({ tabId }: { tabId: string }) {
  const [show, setShow] = useTabState(tabId, "showHistory", true);
  if (show) return null;
  return (
    <button className="btn btn-ghost btn-sm" onClick={() => setShow(true)}>
      <History size={13} /> {t("History")}
    </button>
  );
}

/**
 * Tool content with a saved-history pane on the right. History is stored in SQLite,
 * so it survives restarts; clicking an entry runs it again.
 */
export function WithHistory<T>({
  tabId,
  history,
  onPick,
  primary,
  secondary,
  badge,
  empty,
  children,
}: {
  tabId: string;
  history: History<T>;
  onPick: (payload: T) => void;
  primary: (e: HistoryEntry<T>) => ReactNode;
  secondary?: (e: HistoryEntry<T>) => ReactNode;
  badge?: (e: HistoryEntry<T>) => ReactNode;
  empty?: string;
  children: ReactNode;
}) {
  const [show, setShow] = useTabState(tabId, "showHistory", true);
  const [split, setSplit] = useTabState(tabId, "historySplit", 0.76);
  if (!show) return <>{children}</>;

  const side = (
    <div className="flex min-h-0 flex-1 flex-col bg-sidebar">
      <div className="pane-header bg-sidebar">
        <History size={13} className="text-subtle" />
        <span className="label">{t("History")}</span>
        <div className="ml-auto flex items-center">
          {history.entries.length > 0 && (
            <button
              className="icon-btn h-6 w-6"
              title={t("Clear history")}
              onClick={() => history.clear()}
            >
              <Trash2 size={12} />
            </button>
          )}
          <button
            className="icon-btn h-6 w-6"
            title={t("Hide history")}
            onClick={() => setShow(false)}
          >
            <X size={13} />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-1">
        {history.entries.length === 0 && (
          <div className="p-3 text-[12px] text-subtle">
            {empty ?? t("Lookups you run appear here.")}
          </div>
        )}
        {history.entries.map((h) => (
          <div key={h.id} className="group relative">
            <button
              className="flex w-full flex-col gap-0.5 rounded-[5px] px-2.5 py-1.5 pr-7 text-left hover:bg-hover"
              onClick={() => onPick(h.payload)}
            >
              <div className="flex w-full min-w-0 items-center gap-2">
                <span className="mono min-w-0 flex-1 truncate text-[12px]">{primary(h)}</span>
                {badge?.(h)}
              </div>
              <div className="flex w-full items-center gap-1.5 text-[11px] text-subtle">
                <span className="min-w-0 truncate">{secondary?.(h)}</span>
                <span className="ml-auto shrink-0">{relativeTime(h.createdAt)}</span>
              </div>
            </button>
            <button
              className="icon-btn absolute right-1 top-1.5 h-5 w-5 opacity-0 group-hover:opacity-100"
              title={t("Remove from history")}
              onClick={() => history.remove(h.id)}
            >
              <X size={11} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <SplitPane
      left={<div className="flex min-h-0 flex-1 flex-col">{children}</div>}
      right={side}
      ratio={split}
      onRatio={setSplit}
    />
  );
}
