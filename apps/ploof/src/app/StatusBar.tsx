import { Archive, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { toast, UpdateButton } from "@fizz/ui";
import { useUpdate } from "@fizz/hooks/update";
import { errorMessage, quarantineApi, systemApi } from "@/lib/ipc";
import { formatBytes } from "@/lib/format";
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
  const [emptying, setEmptying] = useState(false);
  const update = useUpdate(useSettings((s) => s.checkUpdates));

  useEffect(() => {
    systemApi
      .appInfo()
      .then((i) => setVersion(i.version))
      .catch(() => {});
  }, []);

  const emptyNow = async () => {
    setEmptying(true);
    try {
      const freed = await quarantineApi.empty({ kind: "all" });
      await useQuarantine.getState().changed();
      toast.ok(t("Freed {size}.", { size: formatBytes(freed) }));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setEmptying(false);
    }
  };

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
      {!!bytes && (
        <button
          className="btn btn-sm h-[20px] px-2 text-[11px]"
          disabled={emptying}
          onClick={emptyNow}
        >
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
