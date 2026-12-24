import {
  ChevronRight,
  EyeOff,
  PanelLeftClose,
  Plus,
  Search,
  Settings,
  Star,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { openContextMenu } from "@/components/ContextMenu";
import { cn } from "@/lib/utils";
import { useSettings } from "@/stores/settings";
import { useWorkspace } from "@/stores/workspace";
import { CATEGORIES, CATEGORY_ICON, getTool, TOOLS, type ToolDef } from "@/tools/registry";
import { t } from "@/i18n";

export function Sidebar() {
  const ws = useWorkspace();
  const hidden = useSettings((s) => s.hiddenTools);
  const showFav = useSettings((s) => s.sidebarShowFavorites);
  const [filter, setFilter] = useState("");
  const activeToolId = ws.tabs.find((t) => t.id === ws.activeTabId)?.toolId;
  const visible = useMemo(() => TOOLS.filter((t) => !t.hidden && !hidden.includes(t.id)), [hidden]);

  if (ws.sidebarCollapsed) return <Rail tools={visible} activeToolId={activeToolId} />;

  const q = filter.trim().toLowerCase();
  const filtered = q
    ? visible.filter((tool) =>
        `${tool.name} ${t(tool.name)} ${tool.keywords ?? ""} ${tool.category} ${t(tool.category)}`
          .toLowerCase()
          .includes(q),
      )
    : null;
  const favorites = ws.favorites.map(getTool).filter((t): t is ToolDef => !!t && !t.hidden);

  return (
    <aside
      className="relative flex shrink-0 flex-col border-r border-line bg-sidebar"
      style={{ width: ws.sidebarWidth }}
    >
      <div className="px-2.5 pb-2 pt-2.5">
        <div className="flex h-[28px] items-center gap-2 rounded-[6px] border border-line bg-panel px-2 text-subtle focus-within:border-accent-line">
          <Search size={13} />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setFilter("");
              if (e.key === "Enter" && filtered?.[0]) {
                ws.openTool(filtered[0].id);
                setFilter("");
              }
            }}
            placeholder={t("Filter tools")}
            className="min-w-0 flex-1 bg-transparent text-[12.5px] text-text outline-none placeholder:text-subtle"
          />
          {filter && (
            <button className="icon-btn h-5 w-5" onClick={() => setFilter("")}>
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-3">
        {filtered ? (
          <Group
            title={filtered.length === 1 ? t("1 result") : t("{n} results", { n: filtered.length })}
          >
            {filtered.map((t) => (
              <Item key={t.id} tool={t} active={t.id === activeToolId} />
            ))}
          </Group>
        ) : (
          <>
            {showFav && favorites.length > 0 && (
              <Group title={t("Favorites")} icon={<Star size={11} />}>
                {favorites.map((t) => (
                  <Item key={t.id} tool={t} active={t.id === activeToolId} />
                ))}
              </Group>
            )}
            {CATEGORIES.map((cat) => {
              const tools = visible.filter((t) => t.category === cat);
              if (!tools.length) return null;
              const collapsed = ws.collapsedGroups.includes(cat);
              return (
                <div key={cat} className="mt-2">
                  <button
                    className="group flex h-[24px] w-full items-center gap-1 px-2 text-left"
                    onClick={() => ws.toggleGroup(cat)}
                  >
                    <ChevronRight
                      size={11}
                      className={cn("text-subtle transition-transform", !collapsed && "rotate-90")}
                    />
                    <span className="label">{t(cat)}</span>
                    <span className="ml-auto text-[10.5px] text-subtle opacity-0 group-hover:opacity-100">
                      {tools.length}
                    </span>
                  </button>
                  {!collapsed && (
                    <div className="grid gap-px">
                      {tools.map((t) => (
                        <Item key={t.id} tool={t} active={t.id === activeToolId} />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}
      </nav>

      <div className="flex items-center gap-1 border-t border-line px-1.5 py-1.5">
        <button
          className={cn(
            "flex h-[28px] flex-1 items-center gap-2 rounded-[5px] px-2 text-[12.5px] text-muted hover:bg-hover hover:text-text",
            activeToolId === "settings" && "bg-accent-soft text-text",
          )}
          onClick={() => ws.openTool("settings")}
        >
          <Settings size={14} /> Settings
        </button>
        <button className="icon-btn" title={t("Collapse sidebar")} onClick={ws.toggleSidebar}>
          <PanelLeftClose size={14} />
        </button>
      </div>
      <ResizeHandle />
    </aside>
  );
}

function Group({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-1.5">
      <div className="flex h-[24px] items-center gap-1.5 px-2 text-subtle">
        {icon}
        <span className="label">{title}</span>
        <span className="ml-auto">{action}</span>
      </div>
      <div className="grid gap-px">{children}</div>
    </div>
  );
}

function Item({ tool, active }: { tool: ToolDef; active: boolean }) {
  const ws = useWorkspace();
  const Icon = tool.icon;
  const fav = ws.favorites.includes(tool.id);
  const hide = () => {
    const s = useSettings.getState();
    s.set("hiddenTools", [...s.hiddenTools, tool.id]);
  };
  return (
    <button
      className={cn(
        "group flex h-[28px] w-full min-w-0 items-center gap-2.5 rounded-[5px] px-2 text-left text-[12.5px] text-muted hover:bg-hover hover:text-text",
        active && "bg-accent-soft font-medium text-text hover:bg-accent-soft",
      )}
      onClick={() => ws.openTool(tool.id)}
      onAuxClick={(e) => e.button === 1 && ws.openTool(tool.id, { newTab: true })}
      onContextMenu={(e) =>
        openContextMenu(e, [
          { label: t("Open"), onClick: () => ws.openTool(tool.id) },
          {
            label: t("Open in new tab"),
            icon: <Plus size={13} />,
            onClick: () => ws.openTool(tool.id, { newTab: true }),
          },
          { separator: true },
          {
            label: fav ? t("Remove from favorites") : t("Add to favorites"),
            icon: <Star size={13} />,
            onClick: () => ws.toggleFavorite(tool.id),
          },
          { label: t("Hide from sidebar"), icon: <EyeOff size={13} />, onClick: hide },
        ])
      }
      title={t(tool.description)}
    >
      <Icon
        size={14}
        className={cn("shrink-0", active ? "text-accent" : "text-subtle group-hover:text-muted")}
      />
      <span className="truncate">{t(tool.name)}</span>
    </button>
  );
}

function Rail({ tools, activeToolId }: { tools: ToolDef[]; activeToolId?: string }) {
  const ws = useWorkspace();
  return (
    <aside className="flex w-[46px] shrink-0 flex-col items-center border-r border-line bg-sidebar py-2">
      <div className="flex min-h-0 flex-1 flex-col items-center gap-0.5 overflow-y-auto">
        {CATEGORIES.map((cat, i) => {
          const CatIcon = CATEGORY_ICON[cat];
          return (
            <div key={cat} className="flex flex-col items-center gap-0.5">
              {i > 0 && <div className="my-1.5 h-px w-5 bg-line" />}
              <span title={t(cat)} className="sr-only">
                <CatIcon />
              </span>
              {tools
                .filter((tool) => tool.category === cat)
                .map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <button
                      key={tool.id}
                      title={t(tool.name)}
                      className={cn(
                        "icon-btn h-[30px] w-[30px]",
                        tool.id === activeToolId && "bg-accent-soft text-accent",
                      )}
                      onClick={() => ws.openTool(tool.id)}
                    >
                      <Icon size={15} />
                    </button>
                  );
                })}
            </div>
          );
        })}
      </div>
      <button
        className="icon-btn mt-1 h-[30px] w-[30px]"
        title={t("Settings")}
        onClick={() => ws.openTool("settings")}
      >
        <Settings size={15} />
      </button>
      <button
        className="icon-btn h-[30px] w-[30px]"
        title={t("Expand sidebar")}
        onClick={ws.toggleSidebar}
      >
        <ChevronRight size={15} />
      </button>
    </aside>
  );
}

function ResizeHandle() {
  const setWidth = useWorkspace((s) => s.setSidebarWidth);
  const startX = useRef(0);
  const startW = useRef(0);
  return (
    <div
      className="absolute -right-[3px] top-0 z-20 h-full w-[6px] cursor-col-resize hover:bg-accent-line"
      onDoubleClick={() => setWidth(232)}
      onPointerDown={(e) => {
        e.preventDefault();
        startX.current = e.clientX;
        startW.current = useWorkspace.getState().sidebarWidth;
        const move = (ev: PointerEvent) => setWidth(startW.current + ev.clientX - startX.current);
        const up = () => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
          document.body.style.cursor = "";
        };
        document.body.style.cursor = "col-resize";
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
      }}
    />
  );
}
