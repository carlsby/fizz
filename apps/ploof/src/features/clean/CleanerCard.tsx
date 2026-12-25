import { ChevronDown, ChevronRight, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { cn, ErrorBanner, Spinner, toast } from "@fizz/ui";
import { cleanerText } from "@/cleaners/registry";
import { ConfirmClean } from "@/components/ConfirmClean";
import { SafetyBadge } from "@/components/SafetyBadge";
import { skipReason } from "@/components/skipReasons";
import { formatBytes, formatPercent, relativeTime } from "@/lib/format";
import { systemApi, type ScanProgress } from "@/lib/ipc";
import type { CleanerInfo } from "@/lib/ipc";
import { useCleaners } from "@/stores/cleaners";
import { selectedBytes, skipsQuarantine, useScans } from "@/stores/scans";
import { useSettings } from "@/stores/settings";
import { t } from "@/i18n";

export function CleanerCard({ cleaner }: { cleaner: CleanerInfo }) {
  const text = cleanerText(cleaner.id);
  const state = useScans((s) => s.byId[cleaner.id]);
  const { scan, clean, toggle } = useScans();
  useSettings((s) => s.skipQuarantine[cleaner.id]);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const Icon = text.icon;
  const busy = state?.status === "scanning" || state?.status === "cleaning";
  const result = state?.status === "scanned" ? state.result : undefined;
  const bytes = selectedBytes(state);
  const count = result ? result.count - state!.excluded.length : 0;
  const quarantined = !skipsQuarantine(cleaner.id);
  const elevated = useCleaners((s) => s.elevated);
  // Scanning only reads, so it works without; cleaning needs the rights.
  const blocked = cleaner.needsAdmin && !elevated;

  return (
    <section className="rounded-[9px] border border-line bg-panel">
      <div className="flex items-start gap-3 p-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Icon size={15} className="shrink-0 text-muted" />
            <h2 className="text-[14px] font-semibold">{t(text.name)}</h2>
            <SafetyBadge safety={cleaner.safety} />
            {!quarantined && <span className="badge">{t("Skips quarantine")}</span>}
            {cleaner.needsAdmin && <span className="badge">{t("Needs administrator")}</span>}
          </div>
          <p className="mt-1 text-[12.5px] text-muted">{t(text.description)}</p>
          <p className="mt-1 text-[12px] text-subtle">
            <span className="font-medium">{t("If it is removed:")}</span> {t(text.whenRemoved)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {busy && state?.progress && (
            <span className="text-[12px] text-muted tabular-nums">
              {state.status === "cleaning"
                ? cleanProgressText(state.progress)
                : progressText(state.progress)}
            </span>
          )}
          {result && (
            <span className="text-[13px] font-semibold tabular-nums">{formatBytes(bytes)}</span>
          )}
          <button className="btn" disabled={busy} onClick={() => scan(cleaner.id)}>
            {state?.status === "scanning" ? <Spinner size={13} /> : <RefreshCw size={13} />}
            {result ? t("Scan again") : t("Scan")}
          </button>
          {result && blocked && (
            <button
              className="btn btn-primary"
              title={t("Windows asks first. Ploof then starts again with administrator rights.")}
              onClick={() =>
                void systemApi
                  .restartAsAdmin()
                  .catch(() => toast.info(t("Ploof was not started as administrator.")))
              }
            >
              <ShieldAlert size={13} /> {t("Restart as administrator")}
            </button>
          )}
          {result && !blocked && (
            <button
              className="btn btn-primary"
              disabled={busy || count === 0}
              onClick={() => setConfirm(true)}
            >
              {t("Clean")}
            </button>
          )}
        </div>
      </div>

      {state?.status === "error" && state.error && <ErrorBanner message={t(state.error)} />}

      {state?.status === "cleaning" && (
        <div className="flex items-center gap-2 border-t border-line px-4 py-2.5 text-[12.5px] text-muted">
          <Spinner size={13} /> {t("Cleaning…")}
        </div>
      )}

      {state?.status === "cleaned" && state.cleaned && (
        <div className="border-t border-line px-4 py-2.5 text-[12.5px]">
          <div className="flex items-center gap-2 text-ok">
            <ShieldCheck size={14} />
            {state.cleaned.quarantined
              ? t("Moved {size} to quarantine.", { size: formatBytes(state.cleaned.bytes) })
              : t("Freed {size}.", { size: formatBytes(state.cleaned.bytes) })}
          </div>
          {state.cleaned.skipped.length > 0 && (
            <details className="mt-1.5 text-muted">
              <summary className="cursor-default">
                {t("{n} skipped", { n: state.cleaned.skipped.length })}
              </summary>
              <ul className="mt-1 max-h-40 overflow-y-auto">
                {state.cleaned.skipped.map((s) => (
                  <li key={s.path} className="flex gap-3 py-0.5 text-[12px]">
                    <span className="selectable min-w-0 flex-1 truncate font-mono">{s.path}</span>
                    <span className="shrink-0 text-subtle">{t(skipReason(s.reason))}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      {result && (
        <div className="border-t border-line">
          <button
            className="flex w-full items-center gap-1.5 px-4 py-2 text-left text-[12.5px] text-muted hover:bg-hover"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            {result.count === 0
              ? t("Nothing found.")
              : result.count === 1
                ? t("1 item found")
                : t("{n} items found", { n: result.count })}
          </button>
          {open && result.count > 0 && (
            <ul className="max-h-72 overflow-y-auto px-2 pb-2">
              {result.items.map((f) => {
                const included = !state!.excluded.includes(f.path);
                return (
                  <li key={f.path}>
                    <label className="flex items-center gap-2.5 rounded-[5px] px-2 py-1 text-[12px] hover:bg-hover">
                      <input
                        type="checkbox"
                        checked={included}
                        onChange={() => toggle(cleaner.id, f.path)}
                      />
                      <span
                        className={cn(
                          "selectable min-w-0 flex-1 truncate font-mono",
                          !included && "text-subtle line-through",
                        )}
                        title={f.path}
                      >
                        {f.project ?? f.path}
                      </span>
                      {f.kind && <span className="badge shrink-0">{f.kind}</span>}
                      {f.lastUsed !== null && (
                        <span
                          className="w-[110px] shrink-0 text-right text-subtle"
                          title={t(text?.dateMeans ?? "Project last changed")}
                        >
                          {relativeTime(f.lastUsed)}
                        </span>
                      )}
                      <span className="shrink-0 tabular-nums text-muted">
                        {formatBytes(f.bytes)}
                      </span>
                    </label>
                  </li>
                );
              })}
              {result.count > result.items.length && (
                <li className="px-2 py-1 text-[12px] text-subtle">
                  {t("…and {n} smaller items", { n: result.count - result.items.length })}
                </li>
              )}
            </ul>
          )}
        </div>
      )}

      <ConfirmClean
        open={confirm}
        name={t(text.name)}
        bytes={bytes}
        count={count}
        quarantined={quarantined}
        onClose={() => setConfirm(false)}
        onConfirm={() => void clean(cleaner.id)}
      />
    </section>
  );
}

/** "Found 42…" while the total is unknown, then a percentage. */
function progressText({ done, total }: Pick<ScanProgress, "done" | "total">): string {
  if (total === null) return t("Found {n}…", { n: done });
  return formatPercent(total === 0 ? 1 : done / total);
}

/** "1.2 GB of 14.5 GB (8%)" while cleaning. */
function cleanProgressText({ done, total }: Pick<ScanProgress, "done" | "total">): string {
  const all = total ?? done;
  return t("{done} of {total} ({percent})", {
    done: formatBytes(done),
    total: formatBytes(all),
    percent: formatPercent(all === 0 ? 1 : done / all),
  });
}
