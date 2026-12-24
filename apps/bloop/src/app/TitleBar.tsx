import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, PanelLeft, Search, Square, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Logo } from "./Logo";
import { flushStorage } from "@fizz/hooks";
import { useSettings } from "@/stores/settings";
import { useWorkspace } from "@/stores/workspace";
import { t } from "@/i18n";

export function TitleBar({ onPalette }: { onPalette: () => void }) {
  const win = getCurrentWindow();
  const [maximized, setMaximized] = useState(false);
  const toggleSidebar = useWorkspace((s) => s.toggleSidebar);
  const paletteKey = useSettings((s) => s.shortcuts.palette);

  useEffect(() => {
    win
      .isMaximized()
      .then(setMaximized)
      .catch(() => {});
    const un = win.onResized(() =>
      win
        .isMaximized()
        .then(setMaximized)
        .catch(() => {}),
    );
    return () => {
      un.then((f) => f());
    };
  }, [win]);

  return (
    <header
      data-tauri-drag-region
      className="relative flex h-[38px] shrink-0 items-center border-b border-line bg-sidebar pl-2.5"
    >
      <div data-tauri-drag-region className="flex items-center gap-2">
        <button className="icon-btn" title={t("Toggle sidebar")} onClick={toggleSidebar}>
          <PanelLeft size={15} />
        </button>
        <div data-tauri-drag-region className="flex items-center gap-2 pl-0.5 pr-2">
          <Logo size={19} />
          <span data-tauri-drag-region className="text-[13px] font-semibold">
            {t("bloop")}
          </span>
        </div>
      </div>

      <div
        data-tauri-drag-region
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
      >
        <button
          onClick={onPalette}
          className="no-drag flex h-[26px] w-[clamp(220px,34vw,440px)] items-center gap-2 rounded-[6px] border border-line bg-panel px-2.5 text-[12px] text-subtle hover:border-line-strong hover:text-muted"
        >
          <Search size={13} />
          <span className="flex-1 text-left">{t("Search tools and actions")}</span>
          <span className="kbd">{paletteKey}</span>
        </button>
      </div>

      <div data-tauri-drag-region className="ml-auto flex h-full items-center gap-2">
        <div className="ml-1 flex h-full">
          <button
            className="no-drag grid h-full w-[44px] place-items-center text-muted hover:bg-hover hover:text-text"
            title={t("Minimize")}
            onClick={() => win.minimize()}
          >
            <Minus size={15} />
          </button>
          <button
            className="no-drag grid h-full w-[44px] place-items-center text-muted hover:bg-hover hover:text-text"
            title={maximized ? t("Restore") : t("Maximize")}
            onClick={() => win.toggleMaximize()}
          >
            {maximized ? <Copy size={12} className="-scale-x-100" /> : <Square size={12} />}
          </button>
          <button
            className="no-drag grid h-full w-[46px] place-items-center text-muted hover:bg-[#e81123] hover:text-white"
            title={t("Close")}
            onClick={async () => {
              await flushStorage();
              await win.close();
            }}
          >
            <X size={16} />
          </button>
        </div>
      </div>
    </header>
  );
}
