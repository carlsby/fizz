import { AlertTriangle, Check, Copy, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn, copyText } from "./utils";
import { toast } from "./toast";
import { t } from "./text";

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; title?: string }[];
  className?: string;
}) {
  return (
    <div className={cn("seg", className)} role="group">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.title}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className="switch"
      onClick={() => onChange(!checked)}
    />
  );
}

export function Toggle({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="inline-flex items-center gap-2 text-[12.5px] text-muted select-none">
      <Switch checked={checked} onChange={onChange} />
      {/* Clicking the label text activates the switch button once (native label behaviour). */}
      <span>{children}</span>
    </label>
  );
}

export function Spinner({ size = 14, className }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={cn("spin text-subtle", className)} />;
}

export function CopyButton({
  text,
  label,
  className,
  size = 14,
}: {
  text: string | (() => string);
  label?: string;
  className?: string;
  size?: number;
}) {
  const [done, setDone] = useState(false);
  const click = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await copyText(typeof text === "function" ? text() : text);
      setDone(true);
      setTimeout(() => setDone(false), 1100);
    } catch {
      toast.error(t("Could not copy to clipboard."));
    }
  };
  if (label) {
    return (
      <button type="button" className={cn("btn", className)} onClick={click}>
        {done ? <Check size={size} className="text-ok" /> : <Copy size={size} />} {label}
      </button>
    );
  }
  return (
    <button type="button" className={cn("icon-btn", className)} title={t("Copy")} onClick={click}>
      {done ? <Check size={size} className="text-ok" /> : <Copy size={size} />}
    </button>
  );
}

export function ErrorBanner({
  message,
  onClose,
  action,
}: {
  message: string;
  onClose?: () => void;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5 border-b border-line bg-[color-mix(in_srgb,var(--danger)_8%,var(--panel))] px-3 py-2 text-[12.5px] text-danger">
      <AlertTriangle size={15} className="mt-px shrink-0" />
      <div className="selectable min-w-0 flex-1 whitespace-pre-wrap break-words">{message}</div>
      {action}
      {onClose && (
        <button className="icon-btn -my-1 h-6 w-6" onClick={onClose} title={t("Dismiss")}>
          <X size={13} />
        </button>
      )}
    </div>
  );
}

export function Notice({
  children,
  tone = "info",
  icon,
}: {
  children: ReactNode;
  tone?: "info" | "warn";
  icon?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-ui border px-3 py-2 text-[12px] leading-relaxed",
        tone === "warn"
          ? "border-[color-mix(in_srgb,var(--warn)_35%,var(--line))] bg-[color-mix(in_srgb,var(--warn)_7%,var(--panel))] text-text"
          : "border-line bg-sunken text-muted",
      )}
    >
      {icon}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  children,
  className,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex h-full min-h-[160px] flex-col items-center justify-center gap-2 p-8 text-center text-muted",
        className,
      )}
    >
      {icon && (
        <div className="mb-1 grid h-11 w-11 place-items-center rounded-[10px] border border-line bg-panel text-accent">
          {icon}
        </div>
      )}
      <div className="text-[14px] font-semibold text-text">{title}</div>
      {children && <div className="max-w-[420px] text-[12.5px] leading-relaxed">{children}</div>}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1", className)}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

/** Two resizable panes; ratio is persisted by the caller. */
export function SplitPane({
  left,
  right,
  ratio,
  onRatio,
  vertical = false,
  min = 0.15,
}: {
  left: ReactNode;
  right: ReactNode;
  ratio: number;
  onRatio: (r: number) => void;
  vertical?: boolean;
  min?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const start = (e: React.PointerEvent) => {
    e.preventDefault();
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const move = (ev: PointerEvent) => {
      const r = vertical
        ? (ev.clientY - rect.top) / rect.height
        : (ev.clientX - rect.left) / rect.width;
      onRatio(Math.min(1 - min, Math.max(min, r)));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
    };
    document.body.style.cursor = vertical ? "row-resize" : "col-resize";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    <div
      ref={ref}
      className={cn("flex min-h-0 min-w-0 flex-1", vertical ? "flex-col" : "flex-row")}
    >
      <div
        className="flex min-h-0 min-w-0 flex-col overflow-hidden"
        style={{ flex: `${ratio} 1 0` }}
      >
        {left}
      </div>
      <div
        onPointerDown={start}
        onDoubleClick={() => onRatio(0.5)}
        className={cn(
          "group relative z-10 shrink-0 bg-line",
          vertical ? "h-px cursor-row-resize" : "w-px cursor-col-resize",
        )}
      >
        <div
          className={cn(
            "absolute group-hover:bg-accent-line",
            vertical ? "inset-x-0 -inset-y-1" : "inset-y-0 -inset-x-1",
          )}
        />
      </div>
      <div
        className="flex min-h-0 min-w-0 flex-col overflow-hidden"
        style={{ flex: `${1 - ratio} 1 0` }}
      >
        {right}
      </div>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  width = 440,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[80] grid place-items-center bg-black/40 p-6"
      onMouseDown={onClose}
    >
      <div
        className="w-full rounded-[9px] border border-line bg-raised shadow-[var(--shadow-pop)]"
        style={{ maxWidth: width }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h3 className="text-[14px] font-semibold">{title}</h3>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>
        <div className="px-4 py-4 text-[12.5px] leading-relaxed text-muted">{children}</div>
        {footer && (
          <div className="flex justify-end gap-2 border-t border-line px-4 py-3">{footer}</div>
        )}
      </div>
    </div>
  );
}

export function StatusDot({ tone }: { tone: "ok" | "warn" | "danger" | "idle" | "accent" }) {
  const color = {
    ok: "var(--ok)",
    warn: "var(--warn)",
    danger: "var(--danger)",
    idle: "var(--subtle)",
    accent: "var(--accent)",
  }[tone];
  return (
    <span
      className="inline-block h-[7px] w-[7px] shrink-0 rounded-full"
      style={{ background: color }}
    />
  );
}

/** A font picker that shows each font in itself. A value not in the list shows as Custom. */
export function FontSelect({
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

export { Toasts } from "./Toasts";
export { UpdateButton, type UpdateButtonProps } from "./UpdateButton";
export { toast, useToasts, type Toast } from "./toast";
export { setTranslator } from "./text";
export { cn, copyText, uid } from "./utils";
