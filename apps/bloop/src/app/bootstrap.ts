import { applyTheme } from "./theme";
import { dbApi } from "@/lib/ipc";
import { useEnvStore } from "@/stores/env";
import { useSettings } from "@/stores/settings";
import { useWorkspace } from "@/stores/workspace";
import { getTool } from "@/tools/registry";

/** Restores persisted state and applies startup preferences before the first render. */
export async function bootstrap() {
  const firstRun = (await dbApi.kvGet("bloop.workspace").catch(() => null)) === null;
  await Promise.all([
    useSettings.persist.rehydrate(),
    useWorkspace.persist.rehydrate(),
    useEnvStore.getState().refresh(),
  ]);
  applyTheme();

  const settings = useSettings.getState();
  const ws = useWorkspace.getState();

  // Drop tabs whose tool no longer exists.
  const tabs = ws.tabs.filter((t) => getTool(t.toolId));
  useWorkspace.setState({
    tabs,
    activeTabId: tabs.some((t) => t.id === ws.activeTabId) ? ws.activeTabId : (tabs[0]?.id ?? null),
    closedTabs: [],
  });

  // Startup behaviour.
  if (settings.startup === "home") {
    useWorkspace.setState({ tabs: [], activeTabId: null, tabState: {} });
  } else if (settings.startup === "tool") {
    useWorkspace.setState({ tabs: [], activeTabId: null, tabState: {} });
    if (getTool(settings.startupTool)) useWorkspace.getState().openTool(settings.startupTool);
  } else if (firstRun) {
    useWorkspace.getState().openTool("dns");
  }
}
