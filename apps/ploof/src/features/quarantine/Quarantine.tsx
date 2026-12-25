import { RotateCcw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ErrorBanner, Modal, Spinner, toast } from "@fizz/ui";
import { cleanerText } from "@/cleaners/registry";
import { skipReason } from "@/components/skipReasons";
import { formatBytes, formatDateTime } from "@/lib/format";
import { errorMessage, quarantineApi, type CleanRecord, type EmptyWhat } from "@/lib/ipc";
import { emptyingText } from "@/app/StatusBar";
import { useQuarantine } from "@/stores/quarantine";
import { t } from "@/i18n";

const STATE_LABELS: Record<string, string> = {
  moving: "Moving",
  quarantined: "In quarantine",
  restored: "Restored",
  emptied: "Emptied",
  deleted: "Removed",
  skipped: "Skipped",
};

export function Quarantine() {
  const { bytes, version, changed } = useQuarantine();
  const [cleans, setCleans] = useState<CleanRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ what: EmptyWhat; size: number } | null>(null);

  const load = useCallback(() => {
    quarantineApi
      .cleans(100)
      .then(setCleans)
      .catch((e) => setError(errorMessage(e)));
  }, []);
  useEffect(load, [load, version]);

  const empty = (what: EmptyWhat) => useQuarantine.getState().empty(what);
  const emptying = useQuarantine((s) => s.emptying);

  const restore = async (id: number) => {
    try {
      await quarantineApi.restore(id);
      toast.ok(t("Restored."));
    } catch (e) {
      toast.error(t(errorMessage(e)));
    }
    await changed();
  };

  return (
    <div className="mx-auto flex max-w-[920px] flex-col gap-4 p-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-semibold">{t("Quarantine")}</h1>
          <p className="mt-1 text-[12.5px] text-muted">
            {t(
              "Cleaned files wait here until the quarantine is emptied. They take up space until then.",
            )}
          </p>
        </div>
        {emptying && (
          <span className="flex shrink-0 items-center gap-2 text-[12.5px] text-muted">
            <Spinner size={13} /> {emptyingText(emptying)}
          </span>
        )}
        {!!bytes && !emptying && (
          <button
            className="btn btn-danger shrink-0"
            onClick={() => setConfirm({ what: { kind: "all" }, size: bytes })}
          >
            <Trash2 size={13} />
            {t("Empty all ({size})", { size: formatBytes(bytes) })}
          </button>
        )}
      </div>
      {error && <ErrorBanner message={error} onClose={() => setError(null)} />}
      {cleans?.length === 0 && (
        <p className="border-t border-line pt-4 text-[12.5px] text-muted">
          {t("Nothing has been cleaned yet.")}{" "}
          {t("Every clean is listed here, also after the quarantine is emptied.")}
        </p>
      )}
      {cleans?.map((clean) => {
        const inQuarantine = clean.items.filter((i) => i.state === "quarantined");
        const size = inQuarantine.reduce((sum, i) => sum + i.bytes, 0);
        return (
          <section key={clean.id} className="rounded-[9px] border border-line bg-panel">
            <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold">
                  {t(cleanerText(clean.category).name)}
                </div>
                <div className="text-[12px] text-subtle">{formatDateTime(clean.startedAt)}</div>
              </div>
              {size > 0 && (
                <>
                  <span className="text-[12.5px] tabular-nums text-muted">{formatBytes(size)}</span>
                  <button
                    className="btn btn-sm"
                    onClick={() => setConfirm({ what: { kind: "clean", id: clean.id }, size })}
                  >
                    {t("Empty")}
                  </button>
                </>
              )}
            </div>
            <ul className="max-h-64 overflow-y-auto px-2 py-1.5">
              {clean.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-3 rounded-[5px] px-2 py-1 text-[12px] hover:bg-hover"
                >
                  <span
                    className="selectable min-w-0 flex-1 truncate font-mono"
                    title={item.originalPath}
                  >
                    {item.originalPath}
                  </span>
                  <span className="shrink-0 text-subtle">
                    {item.state === "skipped"
                      ? t(skipReason(item.reason))
                      : t(STATE_LABELS[item.state] ?? item.state)}
                  </span>
                  <span className="w-[70px] shrink-0 text-right tabular-nums text-muted">
                    {formatBytes(item.bytes)}
                  </span>
                  {item.state === "quarantined" ? (
                    <span className="flex shrink-0 gap-0.5">
                      <button
                        className="icon-btn h-6 w-6"
                        title={t("Restore")}
                        onClick={() => restore(item.id)}
                      >
                        <RotateCcw size={12} />
                      </button>
                      <button
                        className="icon-btn h-6 w-6"
                        title={t("Empty")}
                        onClick={() =>
                          setConfirm({ what: { kind: "items", ids: [item.id] }, size: item.bytes })
                        }
                      >
                        <Trash2 size={12} />
                      </button>
                    </span>
                  ) : (
                    <span className="w-[50px] shrink-0" />
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={t("Empty the quarantine?")}
        footer={
          <>
            <button className="btn" onClick={() => setConfirm(null)}>
              {t("Cancel")}
            </button>
            <button
              className="btn btn-danger"
              onClick={() => {
                const what = confirm!.what;
                setConfirm(null);
                void empty(what);
              }}
            >
              {t("Empty")}
            </button>
          </>
        }
      >
        {t("{size} is removed for good and cannot be restored.", {
          size: formatBytes(confirm?.size ?? 0),
        })}
      </Modal>
    </div>
  );
}
