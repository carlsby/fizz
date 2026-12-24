import {
  ArrowRight,
  Bookmark,
  CornerDownLeft,
  Moon,
  PanelLeft,
  Play,
  RotateCcw,
  Settings,
  SquareTerminal,
  Sun,
  TerminalSquare,
  X,
  Maximize2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { dbApi, type SavedCommand } from "@/lib/ipc";
import { cn, envKey } from "@/lib/utils";
import { profileKey, profileLabel, useTerminalProfiles } from "@/stores/env";
import { useSettings } from "@/stores/settings";
import { useWorkspace } from "@/stores/workspace";
import { TOOLS } from "@/tools/registry";
import { isDark } from "./theme";
import { ProfileIcon, terminalActions } from "./TerminalPanel";
import { t } from "@/i18n";
import { SECTIONS, SECTION_KEYWORDS } from "@/features/settings/sections";

interface Entry {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  keywords?: string;
  run: () => void;
}

/** Subsequence fuzzy score; higher is better, -1 = no match. */
function score(q: string, text: string): number {
  if (!q) return 0;
  const t = text.toLowerCase();
  const idx = t.indexOf(q);
  if (idx >= 0) return 1000 - idx * 2 - (t.length - q.length) * 0.1;
  let ti = 0,
    s = 0,
    streak = 0;
  for (const c of q) {
    const f = t.indexOf(c, ti);
    if (f < 0) return -1;
    streak = f === ti ? streak + 1 : 0;
    s += 10 + streak * 5 - (f - ti);
    ti = f + 1;
  }
  return s;
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [saved, setSaved] = useState<SavedCommand[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const ws = useWorkspace();
  const profiles = useTerminalProfiles();
  const settings = useSettings();

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setIndex(0);
    dbApi
      .commandsList()
      .then(setSaved)
      .catch(() => setSaved([]));
    setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  const entries = useMemo<Entry[]>(() => {
    const list: Entry[] = [];
    for (const tool of TOOLS.filter((x) => x.id !== "home")) {
      const Icon = tool.icon;
      list.push({
        id: `tool:${tool.id}`,
        group: "Tools",
        label: t(tool.name),
        hint: tool.category === "App" ? undefined : t(tool.category),
        icon: <Icon size={15} />,
        keywords: `${tool.name} ${tool.keywords ?? ""} ${tool.description} ${t(tool.description)}`,
        run: () => ws.openTool(tool.id),
      });
    }
    for (const sec of SECTIONS) {
      list.push({
        id: `settings:${sec}`,
        group: "Settings",
        label: t("Settings: {section}", { section: t(sec) }),
        icon: <Settings size={15} />,
        keywords: `settings inställningar ${sec} ${SECTION_KEYWORDS[sec] ?? ""}`,
        run: () =>
          ws.openTool("settings", { state: { jump: { section: sec, stamp: Date.now() } } }),
      });
    }
    const dark = isDark();
    list.push(
      {
        id: "a:theme",
        group: "Actions",
        label: dark ? t("Switch to light theme") : t("Switch to dark theme"),
        icon: dark ? <Sun size={15} /> : <Moon size={15} />,
        keywords: "theme dark light mode",
        run: () => settings.set("theme", dark ? "light" : "dark"),
      },
      {
        id: "a:terminal",
        group: "Actions",
        label: ws.terminalOpen ? t("Hide terminal panel") : t("Show terminal panel"),
        icon: <TerminalSquare size={15} />,
        keywords: "terminal console",
        run: () => ws.setTerminal(!ws.terminalOpen),
      },
      {
        id: "a:fullterm",
        group: "Actions",
        label: t("Full-screen terminal"),
        icon: <Maximize2 size={15} />,
        keywords: "terminal fullscreen maximize helskärm",
        run: () => terminalActions.toggleMaximize(),
      },
      {
        id: "a:newterm",
        group: "Actions",
        label: t("New terminal session"),
        icon: <SquareTerminal size={15} />,
        keywords: "terminal shell pty",
        run: () => terminalActions.create(),
      },
      {
        id: "a:sidebar",
        group: "Actions",
        label: t("Toggle sidebar"),
        icon: <PanelLeft size={15} />,
        run: ws.toggleSidebar,
      },
      {
        id: "a:reopen",
        group: "Actions",
        label: t("Reopen closed tab"),
        icon: <RotateCcw size={15} />,
        run: ws.reopenTab,
      },
      {
        id: "a:closeall",
        group: "Actions",
        label: t("Close all tabs"),
        icon: <X size={15} />,
        run: () => useWorkspace.setState({ tabs: [], activeTabId: null }),
      },
      {
        id: "a:settings",
        group: "Actions",
        label: t("Open settings"),
        icon: <Settings size={15} />,
        keywords: "preferences",
        run: () => ws.openTool("settings"),
      },
    );
    for (const p of profiles) {
      list.push({
        id: `term:${profileKey(p)}`,
        group: "Terminal",
        label: t("New terminal: {name}", { name: profileLabel(p) }),
        icon: <ProfileIcon profile={p} size={15} />,
        keywords: "terminal shell open session wsl bash zsh powershell",
        run: () => terminalActions.create(p),
      });
    }
    for (const c of saved) {
      list.push({
        id: `cmd:${c.id}`,
        group: "Saved commands",
        label: c.name,
        hint: c.command,
        icon: <Bookmark size={15} />,
        keywords: c.command,
        run: () =>
          ws.openTool("terminal-runner", {
            state: {
              command: c.command,
              autorun: Date.now(),
              runEnv: c.env ? envKey(c.env) : null,
            },
          }),
      });
    }
    return list;
  }, [ws, profiles, settings, saved]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return [
        ...entries.filter((e) => e.group === "Tools"),
        ...entries.filter((e) => e.group === "Actions"),
      ];
    }
    return entries
      .map((e) => ({
        e,
        s: Math.max(score(q, e.label) * 1.5, score(q, `${e.label} ${e.keywords ?? ""}`)),
      }))
      .filter((x) => x.s >= 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 60)
      .map((x) => x.e);
  }, [entries, query]);

  useEffect(() => {
    setIndex(0);
  }, [query]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
  }, [index]);

  if (!open) return null;
  const run = (e: Entry | undefined) => {
    if (!e) return;
    onClose();
    e.run();
  };
  let lastGroup = "";

  return (
    <div
      className="fixed inset-0 z-[85] flex justify-center bg-black/25 pt-[12vh]"
      onMouseDown={onClose}
    >
      <div
        className="flex h-fit max-h-[min(560px,70vh)] w-[min(620px,90vw)] flex-col overflow-hidden rounded-[10px] border border-line bg-raised shadow-[var(--shadow-pop)]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-line px-3.5">
          <ArrowRight size={15} className="text-accent" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setIndex((i) => Math.min(results.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setIndex((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                run(results[index]);
              } else if (e.key === "Escape") onClose();
            }}
            placeholder={t("Type a tool, action, shell or saved command…")}
            className="h-[46px] flex-1 bg-transparent text-[14px] outline-none placeholder:text-subtle"
          />
        </div>
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {results.length === 0 && (
            <div className="px-3 py-6 text-center text-[12.5px] text-subtle">{t("No matches")}</div>
          )}
          {results.map((r, i) => {
            const header = r.group !== lastGroup ? r.group : null;
            lastGroup = r.group;
            return (
              <div key={r.id + i}>
                {header && <div className="label px-2.5 pb-1 pt-2.5">{t(header)}</div>}
                <button
                  data-index={i}
                  onMouseMove={() => setIndex(i)}
                  onClick={() => run(r)}
                  className={cn(
                    "flex h-[32px] w-full items-center gap-3 rounded-[6px] px-2.5 text-left text-[13px]",
                    i === index ? "bg-accent-soft text-text" : "text-muted",
                  )}
                >
                  <span className={i === index ? "text-accent" : "text-subtle"}>{r.icon}</span>
                  <span className="truncate">{r.label}</span>
                  {r.hint && (
                    <span className="ml-auto max-w-[45%] truncate pl-3 font-mono text-[11px] text-subtle">
                      {r.hint}
                    </span>
                  )}
                  {i === index && !r.hint && (
                    <CornerDownLeft size={12} className="ml-auto text-subtle" />
                  )}
                  {i === index && r.group === "Saved commands" && (
                    <Play size={12} className="text-subtle" />
                  )}
                </button>
              </div>
            );
          })}
        </div>
        <div className="flex items-center gap-3 border-t border-line px-3 py-1.5 text-[11px] text-subtle">
          <span>
            <span className="kbd">↑</span> <span className="kbd">↓</span> {t("navigate")}
          </span>
          <span>
            <span className="kbd">{t("Enter")}</span> {t("open")}
          </span>
          <span>
            <span className="kbd">{t("Esc")}</span> {t("close")}
          </span>
        </div>
      </div>
    </div>
  );
}
