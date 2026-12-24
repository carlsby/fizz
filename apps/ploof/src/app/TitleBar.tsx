import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, PanelLeft, Square, X } from "lucide-react";
import { useEffect, useState } from "react";
import { flushStorage } from "@fizz/hooks";
import { Logo } from "./Logo";
import { useWorkspace } from "@/stores/workspace";
import { t } from "@/i18n";

export function TitleBar() {
  const win = getCurrentWindow();
  const [maximized, setMaximized] = useState(false);
  const toggleSidebar = useWorkspace((s) => s.toggleSidebar);

  useEffect(() => {
    const update = () =>
      win
        .isMaximized()
        .then(setMaximized)
        .catch(() => {});
    update();
    const un = win.onResized(update);
    return () => {
      un.then((f) => f());
    };
  }, [win]);

  const winButton = "no-drag grid h-full w-[44px] place-items-center text-muted hover:bg-hover";
  return (
    <header
      data-tauri-drag-region
      className="flex h-[38px] shrink-0 items-center border-b border-line bg-sidebar pl-2.5"
    >
      <button className="icon-btn" title={t("Toggle sidebar")} onClick={toggleSidebar}>
        <PanelLeft size={15} />
      </button>
      <div data-tauri-drag-region className="flex items-center gap-2 pl-2.5">
        <Logo size={19} />
        <span data-tauri-drag-region className="text-[13px] font-semibold">
          ploof
        </span>
      </div>
      <div data-tauri-drag-region className="ml-auto flex h-full">
        <button className={winButton} title={t("Minimize")} onClick={() => win.minimize()}>
          <Minus size={15} />
        </button>
        <button
          className={winButton}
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
    </header>
  );
}
