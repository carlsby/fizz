import { Check, Download, FolderOpen, Keyboard, RotateCcw, Upload } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { comboFromEvent } from "@/app/shortcuts";
import { Logo } from "@/app/Logo";
import { Modal, Segmented, Switch } from "@/components/ui";
import { RESOLVERS } from "@/features/dns/resolvers";
import { dbApi, errorMessage, toolsApi, type AppInfo } from "@/lib/ipc";
import { cn } from "@/lib/utils";
import { profileKey, profileLabel, profilesFor, useEnvStore } from "@/stores/env";
import {
  ACCENTS,
  DEFAULT_SHORTCUTS,
  MONO_FONTS,
  SHORTCUT_LABELS,
  UI_FONTS,
  useSettings,
  type ShortcutAction,
} from "@/stores/settings";
import { toast } from "@/stores/toast";
import { useWorkspace } from "@/stores/workspace";
import { CATEGORIES, TOOLS, type ToolProps } from "@/tools/registry";
import { t } from "@/i18n";
import { useTabState } from "@/hooks/useTabState";
import { SECTIONS } from "./sections";

function Row({
  title,
  hint,
  children,
  stacked,
}: {
  title: string;
  hint?: ReactNode;
  children: ReactNode;
  stacked?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex gap-6 border-b border-line py-3.5",
        stacked ? "flex-col gap-2.5" : "items-center",
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium">{title}</div>
        {hint && <div className="hint mt-0.5">{hint}</div>}
      </div>
      <div className={cn("flex shrink-0 items-center gap-2", stacked && "w-full")}>{children}</div>
    </div>
  );
}

function Section({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section data-section={name} className="pb-8">
      <h2 className="mb-1 text-[15px] font-semibold">{t(name)}</h2>
      {children}
    </section>
  );
}

function FontSelect({
  value,
  fonts,
  onChange,
}: {
  value: string;
  fonts: { name: string; css: string }[];
  onChange: (v: string) => void;
}) {
  const known = fonts.some((f) => f.css === value);
  return (
    <select
      className="select w-[220px]"
      value={known ? value : "__custom"}
      onChange={(e) => e.target.value !== "__custom" && onChange(e.target.value)}
      style={{ fontFamily: value }}
    >
      {fonts.map((f) => (
        <option key={f.name} value={f.css} style={{ fontFamily: f.css }}>
          {f.name}
        </option>
      ))}
      {!known && <option value="__custom">{t("Custom")}</option>}
    </select>
  );
}

function ShortcutRecorder({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [recording, setRecording] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <button
      ref={ref}
      data-shortcut-recorder
      className={cn(
        "flex h-[28px] min-w-[150px] items-center justify-center gap-1 rounded-ui border px-2 text-[12px]",
        recording
          ? "border-accent bg-accent-soft text-accent"
          : "border-line bg-raised hover:bg-hover",
      )}
      onClick={() => setRecording(true)}
      onBlur={() => setRecording(false)}
      onKeyDown={(e) => {
        if (!recording) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Escape") {
          setRecording(false);
          return;
        }
        if (e.key === "Backspace" && !e.ctrlKey && !e.altKey) {
          onChange("");
          setRecording(false);
          return;
        }
        const combo = comboFromEvent(e.nativeEvent);
        if (combo && /^(Ctrl|Alt|Meta)\+|^F\d+$/.test(combo)) {
          onChange(combo);
          setRecording(false);
          ref.current?.blur();
        }
      }}
    >
      {recording ? (
        "Press keys… (Esc cancels)"
      ) : value ? (
        value.split("+").map((k, i) => (
          <span key={i} className="kbd">
            {k}
          </span>
        ))
      ) : (
        <span className="text-subtle">{t("Unassigned")}</span>
      )}
    </button>
  );
}

export default function Settings({ tabId }: ToolProps) {
  const s = useSettings();
  const ws = useWorkspace();
  const env = useEnvStore();
  const [section, setSection] = useState<string>(SECTIONS[0]);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [stats, setStats] = useState<[string, number][]>([]);
  const [confirmReset, setConfirmReset] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  const loadStats = () =>
    dbApi
      .historyStats()
      .then(setStats)
      .catch(() => {});
  const [termFont, setTermFont] = useState<string | null>(null);
  useEffect(() => {
    toolsApi
      .appInfo()
      .then(setInfo)
      .catch(() => {});
    toolsApi
      .terminalFontHint()
      .then(setTermFont)
      .catch(() => {});
    loadStats();
  }, []);

  const go = (name: string) => {
    setSection(name);
    scroller.current
      ?.querySelector(`[data-section="${name}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  // The command palette jumps to a section by setting { section, stamp } on this tab.
  const [jump] = useTabState<{ section: string; stamp: number } | null>(tabId, "jump", null);
  useEffect(() => {
    if (!jump) return;
    const id = setTimeout(() => go(jump.section), 30);
    return () => clearTimeout(id);
  }, [jump?.stamp]); // eslint-disable-line react-hooks/exhaustive-deps
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    let current: string = SECTIONS[0];
    el.querySelectorAll<HTMLElement>("[data-section]").forEach((n) => {
      if (n.getBoundingClientRect().top - top < 80) current = n.dataset.section!;
    });
    setSection(current);
  };

  const exportSettings = async (includeWorkspace: boolean) => {
    const path = await save({
      defaultPath: `bloop-settings-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (!path) return;
    try {
      const bundle = await dbApi.exportData(includeWorkspace);
      await toolsApi.writeText(path, JSON.stringify(bundle, null, 2));
      toast.ok(t("Settings exported"));
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const importSettings = async () => {
    const path = await open({ filters: [{ name: "Bloop export", extensions: ["json"] }] });
    if (!path || Array.isArray(path)) return;
    try {
      const bundle = JSON.parse(await toolsApi.readText(path));
      await dbApi.importData(bundle);
      await useSettings.persist.rehydrate();
      if (bundle.kv?.some(([k]: [string]) => k === "bloop.workspace"))
        await useWorkspace.persist.rehydrate();
      toast.ok(
        t("Imported settings, {snippets} snippets and {commands} saved commands.", {
          snippets: bundle.snippets?.length ?? 0,
          commands: bundle.commands?.length ?? 0,
        }),
      );
    } catch (e) {
      toast.error(t("Import failed: {error}", { error: errorMessage(e) }));
    }
  };

  const profiles = profilesFor(env.info);

  return (
    <div className="flex min-h-0 flex-1">
      <nav className="w-[200px] shrink-0 border-r border-line bg-sidebar p-2 pt-4">
        <div className="label px-2.5 pb-2">{t("Settings")}</div>
        {SECTIONS.map((n) => (
          <button
            key={n}
            onClick={() => go(n)}
            className={cn(
              "flex h-[28px] w-full items-center rounded-[5px] px-2.5 text-left text-[12.5px] text-muted hover:bg-hover hover:text-text",
              section === n && "bg-accent-soft font-medium text-text",
            )}
          >
            {t(n)}
          </button>
        ))}
      </nav>
      <div ref={scroller} onScroll={onScroll} className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[760px] px-8 pb-[50vh] pt-6">
          <Section name="Appearance">
            <Row title={t("Theme")} hint={t("System follows Windows' light/dark setting.")}>
              <Segmented
                value={s.theme}
                onChange={(v) => s.set("theme", v)}
                options={[
                  { value: "system", label: t("System") },
                  { value: "light", label: t("Light") },
                  { value: "dark", label: t("Dark") },
                ]}
              />
            </Row>
            <Row
              title={t("Accent color")}
              hint={t("Used for focus, selection and highlights.")}
              stacked
            >
              <div className="flex flex-wrap items-center gap-2">
                {ACCENTS.map((a) => (
                  <button
                    key={a.id}
                    title={t(a.name)}
                    onClick={() => s.set("accent", a.id)}
                    className="grid h-[26px] w-[26px] place-items-center rounded-full ring-offset-2 ring-offset-[var(--panel)]"
                    style={{
                      background: `linear-gradient(135deg, ${a.light} 50%, ${a.dark} 50%)`,
                      boxShadow:
                        s.accent === a.id
                          ? `0 0 0 2px var(--panel), 0 0 0 4px ${a.light}`
                          : undefined,
                    }}
                  >
                    {s.accent === a.id && <Check size={13} color="#fff" />}
                  </button>
                ))}
                <label className="ml-2 flex items-center gap-2 text-[12px] text-muted">
                  {t("Custom")}
                  <input
                    type="color"
                    className="h-[26px] w-[38px] cursor-pointer rounded border border-line bg-transparent"
                    value={
                      s.accent.startsWith("#")
                        ? s.accent
                        : (ACCENTS.find((a) => a.id === s.accent)?.light ?? "#0e8a80")
                    }
                    onChange={(e) => s.set("accent", e.target.value)}
                  />
                </label>
              </div>
            </Row>
            <Row title={t("Interface font")}>
              <FontSelect value={s.uiFont} fonts={UI_FONTS} onChange={(v) => s.set("uiFont", v)} />
            </Row>
            <Row title={t("Interface scale")} hint={t("Zoom the whole interface.")}>
              <Segmented
                value={String(s.uiScale)}
                onChange={(v) => s.set("uiScale", Number(v))}
                options={["0.9", "1", "1.1", "1.25"].map((v) => ({
                  value: v,
                  label: `${Math.round(Number(v) * 100)}%`,
                }))}
              />
            </Row>
          </Section>

          <Section name="Language">
            <Row
              title={t("Language")}
              hint={t(
                "The language of menus, buttons and messages. System follows the Windows display language.",
              )}
            >
              <Segmented
                value={s.language}
                onChange={(v) => s.set("language", v)}
                options={[
                  { value: "system", label: t("System") },
                  { value: "sv", label: "Svenska" },
                  { value: "en", label: "English" },
                ]}
              />
            </Row>
          </Section>

          <Section name="Editor">
            <Row title={t("Editor font")} hint={t("Used in editors, output and code.")}>
              <FontSelect
                value={s.editorFont}
                fonts={MONO_FONTS}
                onChange={(v) => s.set("editorFont", v)}
              />
            </Row>
            <Row title={t("Editor font size")}>
              <input
                type="range"
                min={10}
                max={22}
                value={s.editorFontSize}
                onChange={(e) => s.set("editorFontSize", Number(e.target.value))}
                className="w-[160px] accent-[var(--accent)]"
              />
              <span className="mono w-[42px] text-right text-[12px]">
                {s.editorFontSize}
                {t("px")}
              </span>
            </Row>
            <Row title={t("Word wrap")}>
              <Switch checked={s.editorWordWrap} onChange={(v) => s.set("editorWordWrap", v)} />
            </Row>
            <Row title={t("Minimap")}>
              <Switch checked={s.editorMinimap} onChange={(v) => s.set("editorMinimap", v)} />
            </Row>
            <Row
              title={t("Font ligatures")}
              hint={t("Render => and != as ligatures where the font supports it.")}
            >
              <Switch checked={s.editorLigatures} onChange={(v) => s.set("editorLigatures", v)} />
            </Row>
          </Section>

          <Section name="Terminal">
            <Row
              title={t("Default shell")}
              hint={t(
                "Used by the + button and when the terminal panel opens. The arrow next to + lists every shell.",
              )}
            >
              <select
                className="select w-[220px]"
                value={s.defaultTerminal}
                onChange={(e) => s.set("defaultTerminal", e.target.value)}
              >
                <option value="">
                  {t("Automatic ({name})", { name: profileLabel(profiles[0]) })}
                </option>
                {profiles.map((p) => (
                  <option key={profileKey(p)} value={profileKey(p)}>
                    {profileLabel(p)}
                    {p.kind === "wsl" ? " (WSL)" : ""}
                  </option>
                ))}
              </select>
            </Row>
            <Row
              title={t("Use Windows Terminal's font")}
              hint={
                termFont
                  ? t(
                      "Detected: {font}. Keeps oh-my-posh and starship prompt symbols looking the same.",
                      { font: termFont },
                    )
                  : "No Windows Terminal font was found; Nerd Fonts are still used as a fallback for prompt symbols."
              }
            >
              <Switch
                checked={s.terminalMatchWindowsFont}
                onChange={(v) => s.set("terminalMatchWindowsFont", v)}
              />
            </Row>
            <Row
              title={t("Terminal font")}
              hint={t("Used when Windows Terminal's font is off or not found.")}
            >
              <FontSelect
                value={s.terminalFont}
                fonts={MONO_FONTS}
                onChange={(v) => s.set("terminalFont", v)}
              />
            </Row>
            <Row title={t("Terminal font size")}>
              <input
                type="range"
                min={10}
                max={22}
                value={s.terminalFontSize}
                onChange={(e) => s.set("terminalFontSize", Number(e.target.value))}
                className="w-[160px] accent-[var(--accent)]"
              />
              <span className="mono w-[42px] text-right text-[12px]">
                {s.terminalFontSize}
                {t("px")}
              </span>
            </Row>
            <Row title={t("Blinking cursor")}>
              <Switch
                checked={s.terminalCursorBlink}
                onChange={(v) => s.set("terminalCursorBlink", v)}
              />
            </Row>
            <Row title={t("Installed shells")} hint={env.info?.detectionError ?? undefined}>
              <span className="text-[12px] text-muted">
                {profiles.map(profileLabel).join(", ")}
              </span>
              <button
                className="btn"
                onClick={() => env.refresh().then(() => toast.ok(t("Shells detected again")))}
              >
                <RotateCcw size={13} /> {t("Detect again")}
              </button>
            </Row>
          </Section>

          <Section name="DNS">
            <Row title={t("Default DNS resolver")}>
              <select
                className="select w-[220px]"
                value={s.dnsResolver}
                onChange={(e) => s.set("dnsResolver", e.target.value)}
              >
                {RESOLVERS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {t(r.label)}
                  </option>
                ))}
              </select>
            </Row>
            {s.dnsResolver === "custom" && (
              <Row title={t("Custom DNS server")}>
                <input
                  className="input input-mono w-[220px]"
                  value={s.dnsCustomServer}
                  onChange={(e) => s.set("dnsCustomServer", e.target.value)}
                  placeholder="192.168.1.1"
                />
              </Row>
            )}
            <Row title={t("DNS timeout")}>
              <Segmented
                value={String(s.dnsTimeoutMs)}
                onChange={(v) => s.set("dnsTimeoutMs", Number(v))}
                options={["2000", "5000", "10000"].map((v) => ({
                  value: v,
                  label: `${Number(v) / 1000}s`,
                }))}
              />
            </Row>
          </Section>

          <Section name="Keyboard shortcuts">
            <div className="hint mb-2 flex items-center gap-1.5">
              <Keyboard size={12} />{" "}
              {t("Click a shortcut and press a new key combination. Backspace clears it.")}
            </div>
            {(Object.keys(SHORTCUT_LABELS) as ShortcutAction[]).map((a) => (
              <Row key={a} title={t(SHORTCUT_LABELS[a])}>
                <ShortcutRecorder
                  value={s.shortcuts[a] ?? ""}
                  onChange={(v) => s.set("shortcuts", { ...s.shortcuts, [a]: v })}
                />
                <button
                  className="icon-btn"
                  title={t("Restore default")}
                  disabled={s.shortcuts[a] === DEFAULT_SHORTCUTS[a]}
                  onClick={() => s.set("shortcuts", { ...s.shortcuts, [a]: DEFAULT_SHORTCUTS[a] })}
                >
                  <RotateCcw size={13} />
                </button>
              </Row>
            ))}
          </Section>

          <Section name="Sidebar">
            <Row title={t("Show favorites")}>
              <Switch
                checked={s.sidebarShowFavorites}
                onChange={(v) => s.set("sidebarShowFavorites", v)}
              />
            </Row>
            <Row
              title={t("Visible tools")}
              hint={t("Hidden tools are still available from the command palette.")}
              stacked
            >
              <div className="grid w-full grid-cols-2 gap-x-6 gap-y-1">
                {CATEGORIES.flatMap((c) => TOOLS.filter((t) => t.category === c && !t.hidden)).map(
                  (t) => {
                    const Icon = t.icon;
                    const visible = !s.hiddenTools.includes(t.id);
                    return (
                      <label key={t.id} className="flex h-[26px] items-center gap-2 text-[12.5px]">
                        <input
                          type="checkbox"
                          className="accent-[var(--accent)]"
                          checked={visible}
                          onChange={() =>
                            s.set(
                              "hiddenTools",
                              visible
                                ? [...s.hiddenTools, t.id]
                                : s.hiddenTools.filter((x) => x !== t.id),
                            )
                          }
                        />
                        <Icon size={13} className="text-subtle" /> {t.name}
                      </label>
                    );
                  },
                )}
              </div>
            </Row>
            <Row title={t("Sidebar width")}>
              <span className="mono text-[12px] text-muted">
                {ws.sidebarWidth}
                {t("px")}
              </span>
              <button className="btn btn-sm" onClick={() => ws.setSidebarWidth(232)}>
                {t("Reset")}
              </button>
            </Row>
          </Section>

          <Section name="Startup">
            <Row title={t("When Bloop starts")}>
              <Segmented
                value={s.startup}
                onChange={(v) => s.set("startup", v)}
                options={[
                  { value: "restore", label: t("Restore tabs") },
                  { value: "home", label: t("Home") },
                  { value: "tool", label: t("Open a tool") },
                ]}
              />
            </Row>
            {s.startup === "tool" && (
              <Row title={t("Tool to open")}>
                <select
                  className="select w-[220px]"
                  value={s.startupTool}
                  onChange={(e) => s.set("startupTool", e.target.value)}
                >
                  {TOOLS.filter((t) => !t.hidden).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </Row>
            )}
          </Section>

          <Section name="History & data">
            <Row
              title={t("Keep history")}
              hint={t(
                "DNS queries, commands, hosts and URLs you used. Stored only on this computer.",
              )}
            >
              <Switch checked={s.historyEnabled} onChange={(v) => s.set("historyEnabled", v)} />
            </Row>
            <Row title={t("Entries kept per tool")}>
              <Segmented
                value={String(s.historyLimit)}
                onChange={(v) => s.set("historyLimit", Number(v))}
                options={["50", "300", "1000"].map((v) => ({ value: v, label: v }))}
              />
            </Row>
            <Row title={t("Stored history")} stacked>
              <div className="flex w-full flex-wrap items-center gap-2">
                {stats.length === 0 && (
                  <span className="text-[12px] text-subtle">{t("No history stored.")}</span>
                )}
                {stats.map(([kind, n]) => (
                  <span key={kind} className="badge gap-1.5">
                    {kind} · {n}
                    <button
                      className="hover:text-danger"
                      title={t("Clear {kind} history", { kind })}
                      onClick={async () => {
                        await dbApi.historyClear(kind);
                        loadStats();
                      }}
                    >
                      ×
                    </button>
                  </span>
                ))}
                {stats.length > 0 && (
                  <button
                    className="btn btn-sm btn-danger ml-auto"
                    onClick={async () => {
                      await dbApi.historyClear();
                      loadStats();
                      toast.ok(t("History cleared"));
                    }}
                  >
                    {t("Clear all history")}
                  </button>
                )}
              </div>
            </Row>
            <Row
              title={t("Export settings")}
              hint={t("Settings, snippets and saved commands as a JSON file.")}
            >
              <button className="btn" onClick={() => exportSettings(false)}>
                <Download size={13} /> {t("Export")}
              </button>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => exportSettings(true)}
                title={t("Also include open tabs and their contents")}
              >
                {t("+ workspace")}
              </button>
            </Row>
            <Row
              title={t("Import settings")}
              hint={t("Merges snippets and saved commands; replaces settings.")}
            >
              <button className="btn" onClick={importSettings}>
                <Upload size={13} /> {t("Import")}
              </button>
            </Row>
            <Row title={t("Data folder")} hint={info?.dataDir}>
              <button
                className="btn"
                onClick={() => toolsApi.openDataDir().catch((e) => toast.error(errorMessage(e)))}
              >
                <FolderOpen size={13} /> {t("Open")}
              </button>
            </Row>
            <Row
              title={t("Reset Bloop")}
              hint={t(
                "Restores default settings, closes all tabs and clears history. Snippets and saved commands are kept.",
              )}
            >
              <button className="btn btn-danger" onClick={() => setConfirmReset(true)}>
                {t("Reset…")}
              </button>
            </Row>
          </Section>

          <Section name="About">
            <div className="flex items-center gap-4 border-b border-line py-4">
              <Logo size={44} />
              <div>
                <div className="text-[16px] font-semibold">
                  {t("Bloop")}{" "}
                  {info && (
                    <span className="text-[12px] font-normal text-subtle">v{info.version}</span>
                  )}
                </div>
                <div className="text-[12.5px] text-muted">
                  {t("Your everyday developer companion. A sibling of Noot.")}
                </div>
              </div>
            </div>
            <Row
              title={t("Privacy")}
              hint={t(
                "Bloop has no accounts, no cloud sync and no telemetry. Network requests are made only when you run a tool that needs one (DNS, WHOIS, public IP, network scan). Editor contents never leave your computer.",
              )}
              stacked
            >
              <span />
            </Row>
            <Row title={t("System")}>
              <span className="mono text-[12px] text-muted">
                {info ? `${info.os} ${info.arch} · ${info.hostname}` : "…"}
              </span>
            </Row>
          </Section>
        </div>
      </div>
      <Modal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title={t("Reset Bloop?")}
        footer={
          <>
            <button className="btn" onClick={() => setConfirmReset(false)}>
              {t("Cancel")}
            </button>
            <button
              className="btn btn-primary"
              onClick={async () => {
                await dbApi.reset();
                useSettings.getState().reset();
                useWorkspace.setState({
                  tabs: [],
                  activeTabId: null,
                  tabState: {},
                  favorites: ["dns", "whois", "lan"],
                });
                setConfirmReset(false);
                toast.ok(t("Bloop was reset"));
              }}
            >
              {t("Reset")}
            </button>
          </>
        }
      >
        {t(
          "All settings return to their defaults and every open tab is closed. History is deleted. Snippets and saved commands are kept.",
        )}
      </Modal>
    </div>
  );
}
