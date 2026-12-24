import { Clock } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ToolHeader } from "@/components/ToolHeader";
import { CopyButton } from "@/components/ui";
import { useTabState } from "@/hooks/useTabState";
import type { ToolProps } from "@/tools/registry";
import { locale, t } from "@/i18n";

function parse(input: string): { date: Date; unit: string } | null {
  const s = input.trim();
  if (!s) return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    const digits = (s.replace(/^-/, "").split(".")[0] ?? "").length;
    if (digits <= 11) return { date: new Date(n * 1000), unit: "seconds" };
    if (digits <= 14) return { date: new Date(n), unit: "milliseconds" };
    if (digits <= 17) return { date: new Date(n / 1000), unit: "microseconds" };
    return { date: new Date(n / 1e6), unit: "nanoseconds" };
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : { date: d, unit: "date string" };
}

function relative(d: Date) {
  const diff = (d.getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: "auto" });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), "second");
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), "day");
  if (abs < 86400 * 365) return rtf.format(Math.round(diff / (86400 * 30)), "month");
  return rtf.format(Math.round(diff / (86400 * 365)), "year");
}

export default function TimestampConverter({ tabId }: ToolProps) {
  const [input, setInput] = useTabState(tabId, "input", String(Math.floor(Date.now() / 1000)));
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const parsed = useMemo(() => parse(input), [input]);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const rows: [string, string][] = parsed
    ? [
        ["Local", parsed.date.toLocaleString(locale(), { dateStyle: "full", timeStyle: "long" })],
        ["UTC", parsed.date.toUTCString()],
        ["ISO 8601", parsed.date.toISOString()],
        ["RFC 2822", parsed.date.toUTCString().replace("GMT", "+0000")],
        ["Unix seconds", String(Math.floor(parsed.date.getTime() / 1000))],
        ["Unix milliseconds", String(parsed.date.getTime())],
        ["Relative", relative(parsed.date)],
        [
          "Day of year",
          String(
            Math.ceil(
              (parsed.date.getTime() - new Date(parsed.date.getFullYear(), 0, 1).getTime()) /
                86400000,
            ),
          ),
        ],
      ]
    : [];

  return (
    <>
      <ToolHeader toolId="timestamp" />
      <div className="toolbar">
        <input
          className="input input-mono h-[32px] min-w-[260px] flex-1 text-[14px]"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t("1700000000, 1700000000000 or 2024-05-01T12:00:00Z")}
          spellCheck={false}
          autoFocus
        />
        <button className="btn" onClick={() => setInput(String(Math.floor(Date.now() / 1000)))}>
          <Clock size={13} /> {t("Now")}
        </button>
      </div>
      <div className="flex items-center gap-4 border-b border-line bg-sunken px-4 py-2 text-[12px] text-muted">
        <span>
          {t("Now:")} <span className="mono text-text">{Math.floor(now / 1000)}</span>
        </span>
        <span className="mono">{new Date(now).toISOString()}</span>
        <span className="ml-auto">
          {t("Time zone:")} {tz}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {!parsed ? (
          <div className="p-4 text-[12.5px] text-danger">
            {input.trim() ? "Could not interpret that as a timestamp or date." : ""}
          </div>
        ) : (
          <>
            <div className="px-4 pb-1 pt-3 text-[12px] text-subtle">
              {t("Interpreted as")} {parsed.unit}
            </div>
            <table className="data-table">
              <tbody>
                {rows.map(([k, v]) => (
                  <tr key={k}>
                    <td className="w-[160px] text-[12px] text-muted">{t(k)}</td>
                    <td className="mono selectable text-[13px]">{v}</td>
                    <td className="row-actions w-[36px]">
                      <CopyButton text={v} size={13} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </>
  );
}
