import { Check, ChevronDown, Monitor, RefreshCw, SquareTerminal, Terminal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ExecEnv } from "@/lib/ipc";
import { cn, envKey, envLabel } from "@/lib/utils";
import { useAvailableEnvs, useEnvStore } from "@/stores/env";
import { t } from "@/i18n";

export function EnvIcon({ env, size = 14 }: { env: ExecEnv; size?: number }) {
  if (env.kind === "wsl") return <PenguinIcon size={size} />;
  if (env.kind === "cmd") return <SquareTerminal size={size} />;
  return <Terminal size={size} />;
}

/** Small Linux glyph so WSL entries are recognizable at a glance. */
export function PenguinIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 3c-2.4 0-3.8 2-3.8 4.6 0 1.4.3 2.3-.8 3.9C6 13.5 5 15.6 5 17.5 5 20 7.6 21 12 21s7-1 7-3.5c0-1.9-1-4-2.4-6-1.1-1.6-.8-2.5-.8-3.9C15.8 5 14.4 3 12 3Z" />
      <path d="M10 14c.6.5 1.3.8 2 .8s1.4-.3 2-.8" />
      <circle cx="10.5" cy="8.5" r=".6" fill="currentColor" />
      <circle cx="13.5" cy="8.5" r=".6" fill="currentColor" />
    </svg>
  );
}

/**
 * Environment dropdown. `allowFollow` adds a "Follow global" entry used for
 * per-tool environment preferences.
 */
export function EnvPicker({
  value,
  onChange,
  allowFollow,
  followLabel,
  compact,
  className,
  align = "left",
}: {
  value: ExecEnv | null;
  onChange: (env: ExecEnv | null) => void;
  allowFollow?: boolean;
  followLabel?: string;
  compact?: boolean;
  className?: string;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const envs = useAvailableEnvs();
  const { info, loading, refresh } = useEnvStore();

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", h);
    return () => window.removeEventListener("mousedown", h);
  }, [open]);

  const current = value;
  const windows = envs.filter((e) => e.kind !== "wsl");
  const wsl = envs.filter((e) => e.kind === "wsl");

  const item = (env: ExecEnv | null, label: string, sub?: string) => {
    const selected =
      env === null ? current === null : current !== null && envKey(env) === envKey(current);
    return (
      <button
        key={env ? envKey(env) : "follow"}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-[5px] px-2 py-[6px] text-left text-[12.5px] hover:bg-hover",
          selected && "text-text",
        )}
        onClick={() => {
          onChange(env);
          setOpen(false);
        }}
      >
        <span className="grid w-4 place-items-center text-muted">
          {env ? <EnvIcon env={env} /> : <Monitor size={14} />}
        </span>
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {sub && <span className="text-[11px] text-subtle">{sub}</span>}
        <span className="w-4">{selected && <Check size={13} className="text-accent" />}</span>
      </button>
    );
  };

  return (
    <div ref={ref} className={cn("no-drag relative", className)}>
      <button
        className={cn(
          "flex items-center gap-1.5 rounded-[5px] border border-line bg-raised px-2 text-[12px] font-medium hover:bg-hover",
          compact ? "h-[24px]" : "h-[26px]",
        )}
        onClick={() => setOpen((o) => !o)}
        title={t("Execution environment")}
      >
        <span className="text-accent">
          {current ? <EnvIcon env={current} size={13} /> : <Monitor size={13} />}
        </span>
        <span className="max-w-[160px] truncate">
          {current ? envLabel(current) : (followLabel ?? t("Follow global"))}
        </span>
        <ChevronDown size={12} className="text-subtle" />
      </button>
      {open && (
        <div
          className={cn(
            "absolute top-[calc(100%+4px)] z-[70] w-[260px] rounded-[8px] border border-line bg-raised p-1 shadow-[var(--shadow-pop)]",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {allowFollow && item(null, followLabel ?? t("Follow global environment"))}
          <div className="label px-2 pb-1 pt-2">{t("Windows")}</div>
          {windows.map((e) => item(e, envLabel(e)))}
          <div className="flex items-center justify-between px-2 pb-1 pt-2">
            <span className="label">{t("WSL distributions")}</span>
            <button
              className="icon-btn h-5 w-5"
              title={t("Detect again")}
              onClick={() => refresh()}
            >
              <RefreshCw size={11} className={loading ? "spin" : ""} />
            </button>
          </div>
          {wsl.map((e) => {
            const d = info?.distros.find((x) => e.kind === "wsl" && x.name === e.distro);
            return item(
              e,
              envLabel(e),
              [d?.isDefault ? "default" : "", d?.version ? `WSL${d.version}` : ""]
                .filter(Boolean)
                .join(" · "),
            );
          })}
          {wsl.length === 0 && (
            <div className="px-2 pb-2 pt-0.5 text-[11.5px] leading-snug text-subtle">
              {info?.wslInstalled
                ? "WSL is installed but no distributions were found. Install one with: wsl --install Ubuntu"
                : "WSL is not installed on this system."}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
