import { Activity, Moon, Sun, SquareTerminal, X } from "lucide-react";
import { useEffect, useState } from "react";
import { UpdateButton } from "@fizz/ui";
import { useUpdate } from "@fizz/hooks/update";
import { processApi, toolsApi } from "@/lib/ipc";
import { cn } from "@/lib/utils";
import { useProcesses } from "@/stores/processes";
import { useSettings } from "@/stores/settings";
import { useWorkspace } from "@/stores/workspace";
import { isDark } from "./theme";
import { t } from "@/i18n";

export function StatusBar() {
  const running = useProcesses((s) => s.running);
  const { terminalOpen, setTerminal } = useWorkspace();
  const setSetting = useSettings((s) => s.set);
  useSettings((s) => s.theme);
  const [version, setVersion] = useState("");
  const [procOpen, setProcOpen] = useState(false);
  const update = useUpdate(useSettings((s) => s.checkUpdates));
  const count = Object.keys(running).length;

  useEffect(() => {
    toolsApi
      .appInfo()
      .then((i) => setVersion(i.version))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (count === 0) setProcOpen(false);
  }, [count]);

  const dark = isDark();
  return (
    <footer className="relative flex h-[24px] shrink-0 items-center gap-1 border-t border-line bg-sidebar px-2 text-[11.5px] text-muted">
      {count > 0 && (
        <button
          className="flex h-full items-center gap-1.5 px-2 text-accent hover:bg-hover"
          onClick={() => setProcOpen((o) => !o)}
        >
          <Activity size={12} /> {count} {t("running")}
        </button>
      )}
      {procOpen && (
        <div className="absolute bottom-[26px] left-2 z-50 w-[360px] rounded-[8px] border border-line bg-raised p-1 shadow-[var(--shadow-pop)]">
          {Object.entries(running).map(([id, p]) => (
            <div
              key={id}
              className="flex items-center gap-2 rounded-[5px] px-2 py-1.5 text-[12px] hover:bg-hover"
            >
              <span className="min-w-0 flex-1 truncate font-mono">{p.label}</span>
              <span className="text-subtle">{Math.round((Date.now() - p.startedAt) / 1000)}s</span>
              <button
                className="icon-btn h-5 w-5"
                title={t("Stop")}
                onClick={() => processApi.kill(Number(id))}
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="ml-auto flex h-full items-center">
        <UpdateButton {...update} />
        <button
          className={cn(
            "flex h-full items-center gap-1.5 px-2 hover:bg-hover hover:text-text",
            terminalOpen && "text-text",
          )}
          onClick={() => setTerminal(!terminalOpen)}
        >
          <SquareTerminal size={12} /> {t("Terminal")}
        </button>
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
