import { getCurrentWindow } from "@tauri-apps/api/window";
import { Suspense, useEffect, useMemo, useState } from "react";
import { CommandPalette } from "./CommandPalette";
import { Sidebar } from "./Sidebar";
import { StatusBar } from "./StatusBar";
import { TabBar } from "./TabBar";
import { TerminalPanel, terminalActions, useTerminalMaximized } from "./TerminalPanel";
import { TitleBar } from "./TitleBar";
import { Toasts } from "./Toasts";
import { useShortcuts } from "./shortcuts";
import { installThemeListeners } from "./theme";
import { ContextMenuHost } from "@/components/ContextMenu";
import { Spinner } from "@/components/ui";
import { flushStorage } from "@/lib/storage";
import { cn } from "@/lib/utils";
import { useWorkspace } from "@/stores/workspace";
import { getTool } from "@/tools/registry";
import Home from "@/features/home/Home";
import { ErrorBoundary } from "./ErrorBoundary";
import { useLang } from "@/i18n";

export function App() {
  const [paletteOpen, setPaletteOpen] = useState(false);
  // Re-renders the whole tree when the language changes; t() reads it at render time.
  const lang = useLang();
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const tabs = useWorkspace((s) => s.tabs);
  const activeTabId = useWorkspace((s) => s.activeTabId);
  const terminalOpen = useWorkspace((s) => s.terminalOpen);
  const fullTerminal = useTerminalMaximized() && terminalOpen;

  useEffect(() => {
    installThemeListeners();
    const un = getCurrentWindow().onCloseRequested(async () => {
      await flushStorage();
    });
    const block = (e: MouseEvent) => {
      // Native feel: no browser context menu except in text fields and editors.
      const t = e.target as HTMLElement;
      if (!t.closest("input, textarea, .monaco-editor, .xterm, .selectable, pre, td"))
        e.preventDefault();
    };
    const palette = () => setPaletteOpen(true);
    window.addEventListener("contextmenu", block);
    window.addEventListener("bloop:palette", palette);
    return () => {
      un.then((f) => f());
      window.removeEventListener("contextmenu", block);
      window.removeEventListener("bloop:palette", palette);
    };
  }, []);

  const handlers = useMemo(() => {
    const ws = () => useWorkspace.getState();
    return {
      palette: () => setPaletteOpen((o) => !o),
      toggleSidebar: () => ws().toggleSidebar(),
      toggleTerminal: () => ws().setTerminal(!ws().terminalOpen),
      newTerminal: () => terminalActions.create(),
      fullTerminal: () => terminalActions.toggleMaximize(),
      closeTab: () => {
        const id = ws().activeTabId;
        if (id) ws().closeTab(id);
      },
      nextTab: () => ws().cycle(1),
      prevTab: () => ws().cycle(-1),
      settings: () => ws().openTool("settings"),
      home: () => useWorkspace.setState({ activeTabId: null }),
      reopenTab: () => ws().reopenTab(),
    };
  }, []);
  useShortcuts(handlers);

  return (
    <div className="flex h-full flex-col">
      <TitleBar onPalette={() => setPaletteOpen(true)} />
      <div className="flex min-h-0 flex-1">
        {!fullTerminal && <Sidebar />}
        <main className="relative flex min-w-0 flex-1 flex-col bg-panel">
          {!fullTerminal && <TabBar onNew={() => setPaletteOpen(true)} />}
          <div className={cn("relative min-h-0 flex-1", fullTerminal && "hidden")}>
            {(!activeTabId || !tabs.length) && (
              <div className="absolute inset-0 overflow-auto">
                <Home tabId="home" />
              </div>
            )}
            {tabs.map((tab) => {
              const tool = getTool(tab.toolId);
              if (!tool) return null;
              const C = tool.component;
              return (
                <section
                  key={tab.id}
                  className={cn(
                    "absolute inset-0 flex flex-col",
                    tab.id !== activeTabId && "hidden",
                  )}
                >
                  <ErrorBoundary name={tool.name}>
                    <Suspense
                      fallback={
                        <div className="grid h-full place-items-center">
                          <Spinner size={18} />
                        </div>
                      }
                    >
                      <C tabId={tab.id} />
                    </Suspense>
                  </ErrorBoundary>
                </section>
              );
            })}
          </div>
          <TerminalPanel />
        </main>
      </div>
      {!fullTerminal && <StatusBar />}
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <ContextMenuHost />
      <Toasts />
    </div>
  );
}
