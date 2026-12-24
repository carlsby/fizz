import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { Terminal } from "@xterm/xterm";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  ChevronDown,
  GitBranch,
  Maximize2,
  Minimize2,
  Plus,
  SquareTerminal,
  Star,
  Terminal as TerminalIcon,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { openContextMenu } from "@/components/ContextMenu";
import { PenguinIcon } from "@/components/EnvPicker";
import { errorMessage, ptyApi, toolsApi, type TerminalProfile } from "@/lib/ipc";
import { cn, uid } from "@/lib/utils";
import { defaultProfile, profileKey, profileLabel, useTerminalProfiles } from "@/stores/env";
import { useSettings } from "@/stores/settings";
import { useWorkspace } from "@/stores/workspace";
import { t } from "@/i18n";

interface Session {
  id: string;
  profile: TerminalProfile;
  cwd: string | null;
  exited: boolean;
  title: string;
}

const useTerminals = create<{
  sessions: Session[];
  active: string | null;
  maximized: boolean;
  add: (profile: TerminalProfile, cwd?: string | null) => void;
  remove: (id: string) => void;
  setActive: (id: string) => void;
  markExited: (id: string) => void;
  toggleMax: () => void;
}>((set) => ({
  sessions: [],
  active: null,
  maximized: false,
  add: (profile, cwd = null) => {
    const id = uid("pty_");
    set((s) => ({
      sessions: [...s.sessions, { id, profile, cwd, exited: false, title: profileLabel(profile) }],
      active: id,
    }));
  },
  remove: (id) =>
    set((s) => {
      const idx = s.sessions.findIndex((x) => x.id === id);
      const sessions = s.sessions.filter((x) => x.id !== id);
      // Like Chrome: closing the active tab activates the neighbour that takes its place.
      const active =
        s.active === id ? (sessions[Math.min(idx, sessions.length - 1)]?.id ?? null) : s.active;
      return { sessions, active };
    }),
  setActive: (id) => set({ active: id }),
  markExited: (id) =>
    set((s) => ({ sessions: s.sessions.map((x) => (x.id === id ? { ...x, exited: true } : x)) })),
  toggleMax: () => set((s) => ({ maximized: !s.maximized })),
}));

/** Imperative helpers used by the command palette and other tools. */
export const terminalActions = {
  create: (profile?: TerminalProfile, cwd?: string | null) => {
    useTerminals.getState().add(profile ?? defaultProfile(), cwd ?? null);
    useWorkspace.getState().setTerminal(true);
  },
  /** Full-screen terminal: the panel takes over everything below the title bar. */
  toggleMaximize: () => {
    const ws = useWorkspace.getState();
    if (!ws.terminalOpen) {
      ws.setTerminal(true);
      useTerminals.setState({ maximized: true });
      return;
    }
    useTerminals.getState().toggleMax();
  },
};

export const useTerminalMaximized = () => useTerminals((s) => s.maximized);

export function ProfileIcon({ profile, size = 13 }: { profile: TerminalProfile; size?: number }) {
  if (profile.kind === "wsl") return <PenguinIcon size={size} />;
  if (profile.kind === "gitBash") return <GitBranch size={size} />;
  if (profile.kind === "cmd") return <SquareTerminal size={size} />;
  return <TerminalIcon size={size} />;
}

/** Nerd Font families commonly used for oh-my-posh / starship prompts; the webview falls back per glyph. */
const NERD_FALLBACKS = [
  "MesloLGL Nerd Font",
  "MesloLGM Nerd Font",
  "MesloLGS Nerd Font",
  "MesloLGS NF",
  "CaskaydiaCove Nerd Font",
  "CaskaydiaMono Nerd Font",
  "JetBrainsMono Nerd Font",
  "FiraCode Nerd Font",
  "Hack Nerd Font",
  "Symbols Nerd Font Mono",
].map((f) => `"${f}"`);

let fontHint: Promise<string | null> | null = null;
const windowsTerminalFont = () => (fontHint ??= toolsApi.terminalFontHint().catch(() => null));

/** Windows Terminal's font first (when enabled), then the chosen font, then Nerd Font fallbacks for prompt glyphs. */
function useTerminalFontFamily() {
  const base = useSettings((s) => s.terminalFont);
  const match = useSettings((s) => s.terminalMatchWindowsFont);
  const [hint, setHint] = useState<string | null>(null);
  useEffect(() => {
    if (match) windowsTerminalFont().then(setHint);
  }, [match]);
  const first = match && hint ? [`"${hint.replace(/"/g, "")}"`] : [];
  return [...first, base, ...NERD_FALLBACKS, "monospace"].join(", ");
}

function readTheme() {
  const css = getComputedStyle(document.documentElement);
  const v = (n: string) => css.getPropertyValue(n).trim();
  const dark = document.documentElement.dataset.theme === "dark";
  return {
    background: v("--panel"),
    foreground: v("--text"),
    cursor: v("--accent"),
    cursorAccent: v("--panel"),
    selectionBackground: dark ? "#3fd0c055" : "#0e8a8033",
    black: dark ? "#1a1a1a" : "#262626",
    brightBlack: "#737373",
    red: dark ? "#f07070" : "#c03b3b",
    brightRed: "#ff8f8f",
    green: dark ? "#4ccf86" : "#1f8a4c",
    brightGreen: "#6fe0a0",
    yellow: dark ? "#e6c07b" : "#9a6a00",
    brightYellow: "#f0d090",
    blue: dark ? "#7aa7ff" : "#2f6bd1",
    brightBlue: "#9cc0ff",
    magenta: dark ? "#c39cff" : "#7246c2",
    brightMagenta: "#d8bcff",
    cyan: dark ? "#3fd0c0" : "#0e8a80",
    brightCyan: "#7ee8dc",
    white: dark ? "#d4d4d4" : "#525252",
    brightWhite: dark ? "#ffffff" : "#171717",
  };
}

function TerminalView({ session, visible }: { session: Session; visible: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const ptyId = useRef<number | null>(null);
  const font = useTerminalFontFamily();
  const size = useSettings((s) => s.terminalFontSize);
  const blink = useSettings((s) => s.terminalCursorBlink);

  useEffect(() => {
    const term = new Terminal({
      fontFamily: font,
      fontSize: useSettings.getState().terminalFontSize,
      cursorBlink: useSettings.getState().terminalCursorBlink,
      allowProposedApi: true,
      scrollback: 10000,
      theme: readTheme(),
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(
      new WebLinksAddon((_e, uri) => {
        openUrl(uri).catch(() => {});
      }),
    );
    term.open(host.current!);
    termRef.current = term;
    fitRef.current = fit;
    try {
      fit.fit();
    } catch {
      /* not visible yet */
    }

    term.attachCustomKeyEventHandler((e) => {
      if (e.type !== "keydown") return true;
      if (e.ctrlKey && e.key.toLowerCase() === "c" && term.hasSelection()) {
        navigator.clipboard.writeText(term.getSelection());
        term.clearSelection();
        return false;
      }
      if (e.ctrlKey && e.key.toLowerCase() === "v") {
        navigator.clipboard.readText().then((t) => {
          if (t && ptyId.current !== null) ptyApi.write(ptyId.current, t);
        });
        return false;
      }
      return true;
    });

    let disposed = false;
    ptyApi
      .spawn(session.profile, term.cols, term.rows, session.cwd, (ev) => {
        if (ev.event === "data") term.write(ev.data);
        else {
          term.write(
            `\r\n\x1b[90m[${ev.code !== null ? t("process exited with code {code}", { code: ev.code }) : t("process exited")}]\x1b[0m\r\n`,
          );
          useTerminals.getState().markExited(session.id);
          ptyId.current = null;
        }
      })
      .then((id) => {
        if (disposed) {
          ptyApi.kill(id);
          return;
        }
        ptyId.current = id;
        ptyApi.resize(id, term.cols, term.rows);
      })
      .catch((e) => {
        term.write(`\x1b[31m${errorMessage(e)}\x1b[0m\r\n`);
        useTerminals.getState().markExited(session.id);
      });

    const data = term.onData((d) => {
      if (ptyId.current !== null) ptyApi.write(ptyId.current, d);
    });
    const resize = term.onResize(({ cols, rows }) => {
      if (ptyId.current !== null) ptyApi.resize(ptyId.current, cols, rows);
    });
    const ro = new ResizeObserver(() => {
      if (host.current && host.current.offsetParent !== null) {
        try {
          fit.fit();
        } catch {
          /* ignore */
        }
      }
    });
    ro.observe(host.current!);
    const onTheme = () => {
      term.options.theme = readTheme();
    };
    window.addEventListener("bloop:theme", onTheme);

    return () => {
      disposed = true;
      window.removeEventListener("bloop:theme", onTheme);
      ro.disconnect();
      data.dispose();
      resize.dispose();
      if (ptyId.current !== null) ptyApi.kill(ptyId.current);
      term.dispose();
    };
  }, [session.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    term.options.fontFamily = font;
    term.options.fontSize = size;
    term.options.cursorBlink = blink;
    try {
      fitRef.current?.fit();
    } catch {
      /* ignore */
    }
  }, [font, size, blink]);

  useEffect(() => {
    if (visible) {
      requestAnimationFrame(() => {
        try {
          fitRef.current?.fit();
        } catch {
          /* ignore */
        }
        termRef.current?.focus();
      });
    }
  }, [visible]);

  return <div ref={host} className={cn("absolute inset-0 bg-panel", !visible && "invisible")} />;
}

export function TerminalPanel() {
  const { sessions, active, add, remove, setActive, maximized, toggleMax } = useTerminals();
  const { terminalOpen, terminalHeight, setTerminal } = useWorkspace();
  const profiles = useTerminalProfiles();
  const defaultKey = useSettings((s) => s.defaultTerminal);
  const setSetting = useSettings((s) => s.set);
  const [menu, setMenu] = useState(false);
  const dragFrom = useRef<number | null>(null);
  const def = profiles.find((p) => profileKey(p) === defaultKey) ?? profiles[0];

  // Opening the panel with no sessions starts the default profile.
  useEffect(() => {
    if (terminalOpen && sessions.length === 0) add(defaultProfile());
    if (!terminalOpen && useTerminals.getState().maximized)
      useTerminals.setState({ maximized: false });
  }, [terminalOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!menu) return;
    const h = () => setMenu(false);
    window.addEventListener("mousedown", h);
    return () => window.removeEventListener("mousedown", h);
  }, [menu]);

  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const y0 = e.clientY,
      h0 = terminalHeight;
    const move = (ev: PointerEvent) =>
      setTerminal(
        true,
        Math.round(Math.min(window.innerHeight - 160, Math.max(120, h0 - (ev.clientY - y0)))),
      );
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
    };
    document.body.style.cursor = "row-resize";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const close = (id: string) => {
    remove(id);
    if (useTerminals.getState().sessions.length === 0) setTerminal(false);
  };

  // Numbers duplicate titles like VS Code: "Ubuntu", "Ubuntu (2)".
  const title = (s: Session) => {
    const same = sessions.filter((x) => x.title === s.title);
    return same.length > 1 ? `${s.title} (${same.indexOf(s) + 1})` : s.title;
  };

  return (
    <div
      className={cn(
        "relative flex flex-col bg-panel",
        maximized ? "min-h-0 flex-1" : "shrink-0 border-t border-line",
        !terminalOpen && "hidden",
      )}
      style={maximized ? undefined : { height: terminalHeight }}
    >
      {!maximized && (
        <div
          onPointerDown={startResize}
          className="absolute -top-[3px] left-0 right-0 z-20 h-[6px] cursor-row-resize hover:bg-accent-line"
        />
      )}
      <div className="flex h-[32px] shrink-0 items-center gap-1 border-b border-line bg-sidebar pl-2 pr-1">
        <span className="label mr-2 pl-1">{t("Terminal")}</span>
        <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [&::-webkit-scrollbar]:hidden">
          {sessions.map((s, i) => (
            <div
              key={s.id}
              draggable
              onDragStart={() => {
                dragFrom.current = i;
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                const from = dragFrom.current;
                dragFrom.current = null;
                if (from === null || from === i) return;
                useTerminals.setState((st) => {
                  const next = [...st.sessions];
                  const [moved] = next.splice(from, 1);
                  if (!moved) return st;
                  next.splice(i, 0, moved);
                  return { sessions: next };
                });
              }}
              // Middle click closes, like browser tabs. preventDefault stops WebView2's autoscroll from eating the click.
              onMouseDown={(e) => {
                if (e.button === 1) e.preventDefault();
                else if (e.button === 0) setActive(s.id);
              }}
              onMouseUp={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  close(s.id);
                }
              }}
              onContextMenu={(e) =>
                openContextMenu(e, [
                  { label: t("Close"), icon: <X size={13} />, onClick: () => close(s.id) },
                  {
                    label: t("Close others"),
                    onClick: () =>
                      sessions.filter((x) => x.id !== s.id).forEach((x) => remove(x.id)),
                    disabled: sessions.length < 2,
                  },
                  { separator: true },
                  {
                    label: t("New {name}", { name: profileLabel(s.profile) }),
                    icon: <Plus size={13} />,
                    onClick: () => add(s.profile),
                  },
                ])
              }
              className={cn(
                "group flex h-[24px] shrink-0 cursor-default items-center gap-1.5 rounded-[5px] pl-2 pr-0.5 text-[12px]",
                s.id === active
                  ? "bg-panel text-text shadow-[0_0_0_1px_var(--line)]"
                  : "text-muted hover:bg-hover",
              )}
              title={profileLabel(s.profile)}
            >
              <span className={s.exited ? "text-subtle" : "text-accent"}>
                <ProfileIcon profile={s.profile} size={12} />
              </span>
              <span
                className={cn("max-w-[160px] truncate", s.exited && "text-subtle line-through")}
              >
                {title(s)}
              </span>
              <button
                className="icon-btn h-[18px] w-[18px] opacity-60 group-hover:opacity-100"
                title={t("Close (middle click)")}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => close(s.id)}
              >
                <X size={11} />
              </button>
            </div>
          ))}
        </div>
        <div className="relative flex items-center">
          <button
            className="icon-btn"
            title={t("New {name}", { name: profileLabel(def) })}
            onClick={() => add(def)}
          >
            <Plus size={14} />
          </button>
          <button
            className="icon-btn w-5"
            title={t("Choose a shell")}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => setMenu((m) => !m)}
          >
            <ChevronDown size={12} />
          </button>
          {menu && (
            <div
              className="absolute right-0 top-[28px] z-50 w-[250px] rounded-[8px] border border-line bg-raised p-1 shadow-[var(--shadow-pop)]"
              onMouseDown={(e) => e.stopPropagation()}
            >
              {profiles.map((p) => {
                const isDefault = profileKey(p) === profileKey(def);
                return (
                  <div
                    key={profileKey(p)}
                    className="group flex items-center rounded-[5px] hover:bg-hover"
                  >
                    <button
                      className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-[6px] text-left text-[12.5px]"
                      onClick={() => {
                        add(p);
                        setMenu(false);
                      }}
                    >
                      <span className="text-muted">
                        <ProfileIcon profile={p} />
                      </span>
                      <span className="truncate">{profileLabel(p)}</span>
                      {p.kind === "wsl" && (
                        <span className="text-[11px] text-subtle">{t("WSL")}</span>
                      )}
                    </button>
                    <button
                      className={cn(
                        "icon-btn mr-1 h-6 w-6",
                        isDefault ? "text-accent" : "opacity-0 group-hover:opacity-100",
                      )}
                      title={isDefault ? t("Default shell") : t("Make default")}
                      onClick={() => setSetting("defaultTerminal", profileKey(p))}
                    >
                      <Star size={12} fill={isDefault ? "currentColor" : "none"} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <button
          className="icon-btn"
          title={maximized ? t("Exit full screen") : t("Full screen")}
          onClick={toggleMax}
        >
          {maximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
        </button>
        <button className="icon-btn" title={t("Hide panel")} onClick={() => setTerminal(false)}>
          <X size={14} />
        </button>
      </div>
      <div className="relative min-h-0 flex-1">
        {sessions.map((s) => (
          <TerminalView key={s.id} session={s} visible={terminalOpen && s.id === active} />
        ))}
      </div>
    </div>
  );
}
