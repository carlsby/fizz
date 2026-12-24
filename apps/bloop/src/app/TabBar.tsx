import { Copy, Plus, X, XCircle } from "lucide-react";
import { useRef, useState } from "react";
import { openContextMenu } from "@/components/ContextMenu";
import { cn } from "@/lib/utils";
import { useWorkspace } from "@/stores/workspace";
import { getTool } from "@/tools/registry";
import { t } from "@/i18n";

export function TabBar({ onNew }: { onNew: () => void }) {
  const { tabs, activeTabId, activate, closeTab, closeOthers, moveTab, openTool } = useWorkspace();
  const dragIndex = useRef<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  return (
    <div className="flex h-[34px] shrink-0 items-stretch border-b border-line bg-sidebar">
      <div
        ref={scroller}
        className="flex min-w-0 flex-1 items-stretch overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        onWheel={(e) => {
          if (scroller.current) scroller.current.scrollLeft += e.deltaY;
        }}
      >
        {tabs.map((tab, i) => {
          const tool = getTool(tab.toolId);
          if (!tool) return null;
          const Icon = tool.icon;
          const active = tab.id === activeTabId;
          const dup =
            tabs.filter((t) => t.toolId === tab.toolId).length > 1
              ? ` ${tabs.filter((t) => t.toolId === tab.toolId).indexOf(tab) + 1}`
              : "";
          return (
            <div
              key={tab.id}
              draggable
              onDragStart={(e) => {
                dragIndex.current = i;
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDropIndex(i);
              }}
              onDragLeave={() => setDropIndex(null)}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex.current !== null && dragIndex.current !== i)
                  moveTab(dragIndex.current, i);
                dragIndex.current = null;
                setDropIndex(null);
              }}
              onDragEnd={() => {
                dragIndex.current = null;
                setDropIndex(null);
              }}
              // Middle click closes, like Chrome. preventDefault on mousedown stops WebView2's autoscroll,
              // which otherwise swallows the click before auxclick fires.
              onMouseDown={(e) => {
                if (e.button === 1) e.preventDefault();
                else if (e.button === 0) activate(tab.id);
              }}
              onMouseUp={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  closeTab(tab.id);
                }
              }}
              onContextMenu={(e) =>
                openContextMenu(e, [
                  { label: t("Close"), icon: <X size={13} />, onClick: () => closeTab(tab.id) },
                  {
                    label: t("Close others"),
                    icon: <XCircle size={13} />,
                    onClick: () => closeOthers(tab.id),
                    disabled: tabs.length < 2,
                  },
                  { separator: true },
                  {
                    label: t("Open another tab of this tool"),
                    icon: <Copy size={13} />,
                    onClick: () => openTool(tab.toolId, { newTab: true }),
                  },
                ])
              }
              title={t(tool.description)}
              className={cn(
                "group relative flex min-w-[110px] max-w-[200px] shrink-0 items-center gap-2 border-r border-line pl-3 pr-1.5 text-[12.5px]",
                active ? "bg-panel text-text" : "text-muted hover:bg-hover hover:text-text",
                dropIndex === i && "shadow-[inset_2px_0_0_var(--accent)]",
              )}
            >
              {active && <span className="absolute inset-x-0 top-0 h-[2px] bg-accent" />}
              {active && <span className="absolute inset-x-0 -bottom-px h-px bg-panel" />}
              <Icon size={13} className={active ? "text-accent" : "text-subtle"} />
              <span className="min-w-0 flex-1 truncate">
                {t(tool.name)}
                {dup}
              </span>
              <button
                className={cn(
                  "icon-btn h-5 w-5 rounded-[4px]",
                  !active && "opacity-0 group-hover:opacity-100",
                )}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => closeTab(tab.id)}
                title={t("Close tab")}
              >
                <X size={12} />
              </button>
            </div>
          );
        })}
        <button className="icon-btn my-auto ml-1 shrink-0" title={t("Open a tool")} onClick={onNew}>
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}
