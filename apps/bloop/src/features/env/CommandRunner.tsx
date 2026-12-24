import {
  ArrowLeftRight,
  Bookmark,
  Eraser,
  FolderOpen,
  History,
  Play,
  Save,
  Square,
  SquareTerminal,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { terminalActions } from "@/app/TerminalPanel";
import { EnvIcon, EnvPicker } from "@/components/EnvPicker";
import { OutputLog } from "@/components/OutputLog";
import { ToolHeader } from "@/components/ToolHeader";
import {
  CopyButton,
  EmptyState,
  Field,
  Modal,
  Segmented,
  Spinner,
  SplitPane,
} from "@/components/ui";
import { useHistory } from "@/hooks/useHistory";
import { useProcess } from "@/hooks/useProcess";
import { useTabState } from "@/hooks/useTabState";
import { pickFolder } from "@/lib/files";
import { dbApi, errorMessage, type ExecEnv, type SavedCommand } from "@/lib/ipc";
import {
  cn,
  envFromKey,
  envKey,
  envLabel,
  envLongLabel,
  formatMs,
  relativeTime,
} from "@/lib/utils";
import { useAvailableEnvs } from "@/stores/env";
import { toast } from "@/stores/toast";
import type { ToolProps } from "@/tools/registry";
import { t } from "@/i18n";

type Proc = ReturnType<typeof useProcess>;

function OutputPane({ title, env, proc }: { title?: string; env: ExecEnv; proc: Proc }) {
  const text = () => proc.lines.map((l) => l.text).join("\n");
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="pane-header">
        <span className="text-accent">
          <EnvIcon env={env} size={13} />
        </span>
        <span className="text-[12px] font-medium">{title ?? envLongLabel(env)}</span>
        {proc.running && <Spinner size={12} className="text-accent" />}
        {!proc.running &&
          proc.durationMs !== null &&
          (proc.cancelled ? (
            <span className="badge badge-warn">{t("Stopped")}</span>
          ) : (
            <span className={cn("badge", proc.exitCode === 0 ? "badge-ok" : "badge-danger")}>
              {t("Exit")} {proc.exitCode ?? "?"}
            </span>
          ))}
        {proc.durationMs !== null && (
          <span className="text-[11px] text-subtle">{formatMs(proc.durationMs)}</span>
        )}
        <span className="text-[11px] text-subtle">
          {proc.lines.length ? t("{n} lines", { n: proc.lines.length }) : ""}
        </span>
        <div className="ml-auto flex">
          {proc.running && (
            <button className="icon-btn hover:text-danger" title={t("Stop")} onClick={proc.cancel}>
              <Square size={12} fill="currentColor" />
            </button>
          )}
          <CopyButton text={text} />
          <button className="icon-btn" title={t("Clear output")} onClick={proc.clear}>
            <Eraser size={13} />
          </button>
        </div>
      </div>
      {proc.error && (
        <div className="border-b border-line px-3 py-2 text-[12px] text-danger">{proc.error}</div>
      )}
      <OutputLog
        lines={proc.lines}
        empty={
          <span className="text-subtle">
            {proc.running ? "Waiting for output…" : "Output appears here."}
          </span>
        }
      />
    </div>
  );
}

export default function CommandRunner({ tabId }: ToolProps) {
  // Without an explicit choice, commands run in Windows PowerShell.
  const env: ExecEnv = { kind: "powershell" };
  const envs = useAvailableEnvs();
  const [command, setCommand] = useTabState(tabId, "command", "");
  const [cwd, setCwd] = useTabState(tabId, "cwd", "");
  const [runEnvKey, setRunEnvKey] = useTabState<string | null>(tabId, "runEnv", null);
  const [compare, setCompare] = useTabState(tabId, "compare", false);
  const [compareKey, setCompareKey] = useTabState<string | null>(tabId, "compareEnv", null);
  const [autorun] = useTabState<number | null>(tabId, "autorun", null);
  const [panel, setPanel] = useTabState<"history" | "saved">(tabId, "panel", "history");
  const [split, setSplit] = useTabState(tabId, "split", 0.5);
  const [saved, setSaved] = useState<SavedCommand[]>([]);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState("");
  const history = useHistory<{ command: string; env: string; cwd: string; exit: number | null }>(
    "command",
    100,
  );
  const a = useProcess({ label: command });
  const b = useProcess({ label: command });
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastAuto = useRef<number | null>(autorun);

  const primary: ExecEnv =
    runEnvKey && envs.some((e) => envKey(e) === runEnvKey) ? envFromKey(runEnvKey) : env;
  const other =
    envs.find((e) => envKey(e) !== envKey(primary) && e.kind === "wsl") ??
    envs.find((e) => envKey(e) !== envKey(primary)) ??
    envs[0];
  const secondary: ExecEnv =
    compareKey && envs.some((e) => envKey(e) === compareKey) ? envFromKey(compareKey) : other;

  const reloadSaved = () =>
    dbApi
      .commandsList()
      .then(setSaved)
      .catch(() => {});
  useEffect(() => {
    reloadSaved();
  }, []);

  const run = (cmd = command) => {
    if (!cmd.trim()) {
      inputRef.current?.focus();
      return;
    }
    const dir = cwd.trim() || null;
    a.start({ type: "shell", env: primary, command: cmd, cwd: dir });
    if (compare)
      b.start({
        type: "shell",
        env: secondary,
        command: cmd,
        cwd: dir && secondary.kind === primary.kind ? dir : null,
      });
    history.add(`${envKey(primary)}|${cmd}`, {
      command: cmd,
      env: envKey(primary),
      cwd: cwd.trim(),
      exit: null,
    });
  };

  // Commands launched from the palette / saved commands set `autorun`.
  useEffect(() => {
    if (autorun && autorun !== lastAuto.current) {
      lastAuto.current = autorun;
      run(command);
    }
  }, [autorun]); // eslint-disable-line react-hooks/exhaustive-deps

  const running = a.running || b.running;
  const saveCommand = async () => {
    try {
      await dbApi.commandsSave({
        name: saveName.trim() || command.slice(0, 40),
        command,
        env: runEnvKey ? primary : null,
        description: "",
        cwd: cwd.trim() || null,
      });
      toast.ok(t("Command saved"));
      setSaveOpen(false);
      reloadSaved();
      setPanel("saved");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const side = (
    <div className="flex w-[260px] shrink-0 flex-col border-r border-line bg-sidebar">
      <div className="pane-header bg-sidebar">
        <Segmented
          value={panel}
          onChange={setPanel}
          options={[
            {
              value: "history",
              label: (
                <span className="flex items-center gap-1">
                  <History size={12} /> {t("History")}
                </span>
              ),
            },
            {
              value: "saved",
              label: (
                <span className="flex items-center gap-1">
                  <Bookmark size={12} /> {t("Saved")}
                </span>
              ),
            },
          ]}
        />
        {panel === "history" && history.entries.length > 0 && (
          <button
            className="icon-btn ml-auto h-6 w-6"
            title={t("Clear history")}
            onClick={history.clear}
          >
            <Trash2 size={12} />
          </button>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-1">
        {panel === "history" &&
          (history.entries.length === 0 ? (
            <div className="p-3 text-[12px] text-subtle">{t("Commands you run appear here.")}</div>
          ) : (
            history.entries.map((h) => (
              <button
                key={h.id}
                className="group flex w-full flex-col gap-0.5 rounded-[5px] px-2.5 py-1.5 text-left hover:bg-hover"
                onClick={() => {
                  setCommand(h.payload.command);
                  setCwd(h.payload.cwd ?? "");
                }}
                onDoubleClick={() => {
                  setCommand(h.payload.command);
                  run(h.payload.command);
                }}
                title={t("Click to use · double-click to run")}
              >
                <span className="mono w-full truncate text-[12px]">{h.payload.command}</span>
                <span className="flex w-full items-center gap-1.5 text-[11px] text-subtle">
                  <EnvIcon env={envFromKey(h.payload.env)} size={10} />
                  {envLabel(envFromKey(h.payload.env))}
                  <span className="ml-auto">{relativeTime(h.createdAt)}</span>
                </span>
              </button>
            ))
          ))}
        {panel === "saved" &&
          (saved.length === 0 ? (
            <div className="p-3 text-[12px] text-subtle">
              {t(
                "Save a command with the bookmark button to reuse it here and in the command palette.",
              )}
            </div>
          ) : (
            saved.map((c) => (
              <button
                key={c.id}
                className="group flex w-full flex-col gap-0.5 rounded-[5px] px-2.5 py-1.5 text-left hover:bg-hover"
                onClick={() => {
                  setCommand(c.command);
                  setCwd(c.cwd ?? "");
                  setRunEnvKey(c.env ? envKey(c.env) : null);
                }}
                onDoubleClick={() => {
                  setCommand(c.command);
                  setRunEnvKey(c.env ? envKey(c.env) : null);
                  setTimeout(() => run(c.command));
                }}
              >
                <span className="w-full truncate text-[12.5px] font-medium">{c.name}</span>
                <span className="mono w-full truncate text-[11px] text-subtle">{c.command}</span>
              </button>
            ))
          ))}
      </div>
    </div>
  );

  return (
    <>
      <ToolHeader toolId="terminal-runner" />
      <div className="flex min-h-0 flex-1">
        {side}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-col gap-2 border-b border-line p-3">
            <div className="flex items-start gap-2">
              <div className="flex min-w-0 flex-1 items-start gap-2 rounded-ui border border-line bg-panel px-2.5 py-1.5 focus-within:border-accent-line focus-within:shadow-[0_0_0_3px_var(--accent-soft)]">
                <span className="mono select-none pt-px text-[13px] text-accent">
                  {primary.kind === "wsl" ? "$" : primary.kind === "cmd" ? ">" : "PS>"}
                </span>
                <textarea
                  ref={inputRef}
                  rows={Math.min(6, command.split("\n").length)}
                  value={command}
                  onChange={(e) => setCommand(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      if (!running) run();
                    }
                  }}
                  placeholder={t("Type a command · Enter to run · Shift+Enter for a new line")}
                  spellCheck={false}
                  className="mono min-w-0 flex-1 resize-none bg-transparent text-[13px] leading-[20px] outline-none placeholder:text-subtle"
                  autoFocus
                />
              </div>
              {running ? (
                <button
                  className="btn h-[34px] px-3.5 text-danger"
                  onClick={() => {
                    a.cancel();
                    b.cancel();
                  }}
                >
                  <Square size={12} fill="currentColor" /> {t("Stop")}
                </button>
              ) : (
                <button className="btn btn-primary h-[34px] px-3.5" onClick={() => run()}>
                  <Play size={13} /> {t("Run")}
                </button>
              )}
              <button
                className="btn h-[34px]"
                title={t("Save command")}
                onClick={() => {
                  setSaveName("");
                  setSaveOpen(true);
                }}
                disabled={!command.trim()}
              >
                <Save size={13} />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="label">{t("Run in")}</span>
              <EnvPicker
                compact
                value={runEnvKey ? primary : null}
                onChange={(e) => setRunEnvKey(e ? envKey(e) : null)}
                allowFollow
                followLabel={t("{name} (default)", { name: envLabel(env) })}
              />
              {compare && (
                <>
                  <ArrowLeftRight size={12} className="text-subtle" />
                  <EnvPicker
                    compact
                    value={secondary}
                    onChange={(e) => e && setCompareKey(envKey(e))}
                  />
                </>
              )}
              <button
                className={cn("btn btn-sm", compare && "border-accent-line text-accent")}
                onClick={() => setCompare(!compare)}
              >
                <ArrowLeftRight size={12} /> {t("Compare side by side")}
              </button>
              <div className="ml-auto flex items-center gap-1.5">
                <span className="label">{t("Working dir")}</span>
                <input
                  className="input input-mono h-[24px] w-[260px] text-[12px]"
                  value={cwd}
                  onChange={(e) => setCwd(e.target.value)}
                  placeholder={
                    primary.kind === "wsl"
                      ? "~ (default) or /path or C:\\path"
                      : "%USERPROFILE% (default)"
                  }
                  spellCheck={false}
                />
                <button
                  className="icon-btn"
                  title={t("Choose folder")}
                  onClick={async () => {
                    const p = await pickFolder();
                    if (p) setCwd(p);
                  }}
                >
                  <FolderOpen size={13} />
                </button>
                <button
                  className="icon-btn"
                  title={t("Open a terminal here")}
                  onClick={() => terminalActions.create(primary, cwd.trim() || null)}
                >
                  <SquareTerminal size={13} />
                </button>
              </div>
            </div>
          </div>
          {!a.command && !a.running && !b.command ? (
            <EmptyState icon={<SquareTerminal size={20} />} title={t("Run a command")}>
              {t(
                "Commands run in {env} with live output. Use “Compare side by side” to run the same command in two environments, for example Windows and WSL.",
                { env: envLongLabel(primary) },
              )}
            </EmptyState>
          ) : compare ? (
            <>
              <SplitPane
                ratio={split}
                onRatio={setSplit}
                left={<OutputPane env={primary} proc={a} />}
                right={<OutputPane env={secondary} proc={b} />}
              />
              {!running && a.lines.length + b.lines.length > 0 && (
                <div className="flex items-center gap-2 border-t border-line px-3 py-1.5 text-[12px] text-muted">
                  {a.lines.map((l) => l.text).join("\n") ===
                  b.lines.map((l) => l.text).join("\n") ? (
                    <span className="text-ok">{t("Outputs are identical.")}</span>
                  ) : (
                    <span>{t("Outputs differ.")}</span>
                  )}
                </div>
              )}
            </>
          ) : (
            <OutputPane env={primary} proc={a} title={a.envLabel ?? undefined} />
          )}
        </div>
      </div>
      <Modal
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title={t("Save command")}
        footer={
          <>
            <button className="btn" onClick={() => setSaveOpen(false)}>
              {t("Cancel")}
            </button>
            <button className="btn btn-primary" onClick={saveCommand}>
              {t("Save")}
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label={t("Name")}>
            <input
              className="input"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              placeholder={command.slice(0, 40)}
              autoFocus
              onKeyDown={(e) => e.key === "Enter" && saveCommand()}
            />
          </Field>
          <div className="mono rounded-ui border border-line bg-sunken p-2 text-[12px] text-text">
            {command}
          </div>
          <div className="hint">
            {runEnvKey
              ? t("Will always run in {env}.", { env: envLongLabel(primary) })
              : "Will run in whichever environment is active."}
          </div>
        </div>
      </Modal>
    </>
  );
}
