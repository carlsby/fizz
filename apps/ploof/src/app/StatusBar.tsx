import { Archive, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { Spinner, UpdateButton } from "@fizz/ui";
import { useUpdate } from "@fizz/hooks/update";
import { systemApi } from "@/lib/ipc";
import { formatBytes, formatPercent } from "@/lib/format";
import { useQuarantine } from "@/stores/quarantine";
import { useSettings } from "@/stores/settings";
import { useWorkspace } from "@/stores/workspace";
import { isDark } from "./theme";
import { t } from "@/i18n";

/** Always shows how much is in quarantine, with a button to empty it. */
export function StatusBar() {
  const bytes = useQuarantine((s) => s.bytes);
  const go = useWorkspace((s) => s.go);
  const setSetting = useSettings((s) => s.set);
  useSettings((s) => s.theme);
  const [version, setVersion] = useState("");
  const update = useUpdate(useSettings((s) => s.checkUpdates));

  useEffect(() => {
    systemApi
      .appInfo()
      .then((i) => setVersion(i.version))
      .catch(() => {});
  }, []);

  const emptying = useQuarantine((s) => s.emptying);
  const emptyNow = () => void useQuarantine.getState().empty({ kind: "all" });

  const dark = isDark();
  return (
    <footer className="flex h-[26px] shrink-0 items-center gap-1 border-t border-line bg-sidebar px-2 text-[11.5px] text-muted">
      <button
        className="flex h-full items-center gap-1.5 px-2 hover:bg-hover hover:text-text"
        onClick={() => go("quarantine")}
      >
        <Archive size={12} />
        {t("In quarantine: {size}", { size: formatBytes(bytes ?? 0) })}
      </button>
      {emptying && (
        <span className="flex items-center gap-1.5 px-2">
          <Spinner size={11} /> {emptyingText(emptying)}
        </span>
      )}
      {!!bytes && !emptying && (
        <button className="btn btn-sm h-[20px] px-2 text-[11px]" onClick={emptyNow}>
          {t("Empty now")}
        </button>
      )}
      <div className="ml-auto flex h-full items-center">
        <UpdateButton {...update} />
        <button
          className="flex h-full items-center px-2 hover:bg-hover hover:text-text"
          title={t("Toggle theme")}
          onClick={() => setSetting("theme", dark ? "light" : "dark")}
        >
          {dark ? <Sun size={12} /> : <Moon size={12} />}
        </button>
        {version && <span className="px-2 text-subtle">v{version}</span>}
      </div>
    </footer>
  );
}

/** "Emptying… 1.2 GB of 3.4 GB (35 %)" while the quarantine is emptied. */
export function emptyingText({ done, total }: { done: number; total: number }): string {
  if (total === 0) return t("Emptying…");
  return t("Emptying… {done} of {total} ({percent})", {
    done: formatBytes(done),
    total: formatBytes(total),
    percent: formatPercent(done / total),
  });
}
