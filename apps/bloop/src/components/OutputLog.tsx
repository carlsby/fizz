import { ArrowDownToLine } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { OutputLine } from "@/hooks/useProcess";
import { cn } from "@/lib/utils";
import { t } from "@/i18n";

/** Scrolling, selectable process output with sticky auto-scroll. */
export function OutputLog({
  lines,
  className,
  empty,
  highlight,
}: {
  lines: OutputLine[];
  className?: string;
  empty?: React.ReactNode;
  highlight?: (text: string) => React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [stick, setStick] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (el && stick) el.scrollTop = el.scrollHeight;
  }, [lines, stick]);
  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    setStick(el.scrollHeight - el.scrollTop - el.clientHeight < 24);
  };
  return (
    <div className={cn("relative min-h-0 flex-1", className)}>
      <div
        ref={ref}
        onScroll={onScroll}
        className="log absolute inset-0 overflow-auto bg-panel px-3 py-2"
      >
        {lines.length === 0 && empty}
        {lines.map((l, i) => (
          <div
            key={i}
            className={cn(
              l.kind === "err" && "text-danger",
              l.kind === "sys" && "text-subtle italic",
            )}
          >
            {highlight ? highlight(l.text) : l.text || "\u00a0"}
          </div>
        ))}
      </div>
      {!stick && (
        <button
          className="btn btn-sm absolute bottom-3 right-4 shadow"
          onClick={() => setStick(true)}
        >
          <ArrowDownToLine size={13} /> {t("Follow")}
        </button>
      )}
    </div>
  );
}
