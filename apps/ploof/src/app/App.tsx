import { Toasts } from "@fizz/ui";
import { Overview } from "@/features/overview/Overview";
import { Clean } from "@/features/clean/Clean";
import { Quarantine } from "@/features/quarantine/Quarantine";
import { Settings } from "@/features/settings/Settings";
import { useLang } from "@/i18n";
import { useSettings } from "@/stores/settings";
import { useWorkspace } from "@/stores/workspace";
import { Sidebar } from "./Sidebar";
import { StatusBar } from "./StatusBar";
import { TitleBar } from "./TitleBar";

export function App() {
  useLang();
  const { sidebarOpen } = useWorkspace();
  const showDeveloper = useSettings((s) => s.showDeveloper);
  const saved = useWorkspace((s) => s.area);
  // The Developer view may have been turned off since it was last open.
  const area = saved === "developer" && !showDeveloper ? "overview" : saved;
  return (
    <div className="flex h-full flex-col">
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        {sidebarOpen && <Sidebar />}
        <main className="min-w-0 flex-1 overflow-y-auto bg-bg">
          {area === "overview" && <Overview />}
          {area === "clean" && <Clean area="clean" />}
          {area === "developer" && <Clean area="developer" />}
          {area === "quarantine" && <Quarantine />}
          {area === "settings" && <Settings />}
        </main>
      </div>
      <StatusBar />
      <Toasts />
    </div>
  );
}
