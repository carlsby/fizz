import { ChevronRight, Globe, Play } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { daysUntil, parseWhois } from "./whoisParse";
import { HistoryButton, WithHistory } from "@/components/HistoryPanel";
import { ToolHeader } from "@/components/ToolHeader";
import { CopyButton, EmptyState, ErrorBanner, Spinner } from "@/components/ui";
import { useHistory } from "@/hooks/useHistory";
import { useTabState } from "@/hooks/useTabState";
import { errorMessage, netApi, type WhoisHop } from "@/lib/ipc";
import { cn } from "@/lib/utils";
import type { ToolProps } from "@/tools/registry";
import { t } from "@/i18n";

const fmtDate = (s?: string) => {
  if (!s) return "—";
  const t = Date.parse(s.replace(/ UTC$/, "Z"));
  return Number.isNaN(t) ? s : new Date(t).toLocaleDateString(undefined, { dateStyle: "medium" });
};

export default function Whois({ tabId }: ToolProps) {
  const [query, setQuery] = useTabState(tabId, "query", "");
  const [hops, setHops] = useTabState<WhoisHop[] | null>(tabId, "whois", null);
  const [open, setOpen] = useTabState<number[]>(tabId, "openHops", []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const history = useHistory<{ q: string; summary?: string }>("whois", 80);

  const run = async (raw = query) => {
    const q = raw
      .trim()
      .replace(/^https?:\/\//, "")
      .replace(/\/.*$/, "");
    if (!q) return;
    setLoading(true);
    setError(null);
    try {
      const result = await netApi.whois(q);
      setHops(result);
      setOpen([result.length - 1]);
      const s = parseWhois(result.map((h) => h.response));
      history.add(q, { q, summary: s.registrar ?? s.organization ?? result.at(-1)?.server });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  // Lookups started from Home arrive as tab state with an autorun stamp.
  const [autorun, setAutorun] = useTabState(tabId, "autorun", 0);
  useEffect(() => {
    if (!autorun) return;
    setAutorun(0);
    run();
  }, [autorun]); // eslint-disable-line react-hooks/exhaustive-deps

  const s = useMemo(() => (hops ? parseWhois(hops.map((h) => h.response)) : null), [hops]);
  const days = daysUntil(s?.expires);
  const facts: [string, React.ReactNode][] = s
    ? (
        [
          ["Registrar", s.registrar],
          ["Organization", s.organization],
          ["Address block", s.network && <span className="mono">{s.network}</span>],
          ["Net name", s.netName],
          ["Country", s.country],
          ["Registered", s.created && fmtDate(s.created)],
          ["Updated", s.updated && fmtDate(s.updated)],
          [
            "Expires",
            s.expires && (
              <span className={cn(days !== null && days < 30 && "text-danger")}>
                {fmtDate(s.expires)}
                {days !== null && (
                  <span className="ml-2 text-subtle">({t("{n} days", { n: days })})</span>
                )}
              </span>
            ),
          ],
          ["DNSSEC", s.dnssec],
        ] as [string, React.ReactNode][]
      ).filter(([, v]) => v)
    : [];

  return (
    <>
      <ToolHeader toolId="whois">
        <HistoryButton tabId={tabId} />
      </ToolHeader>
      <div className="toolbar">
        <input
          className="input input-mono h-[30px] min-w-[220px] flex-1"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && run()}
          placeholder={t("example.com, 8.8.8.8 or AS13335")}
          spellCheck={false}
          autoFocus
        />
        <button
          className="btn btn-primary h-[30px] px-3.5"
          onClick={() => run()}
          disabled={loading}
        >
          {loading ? <Spinner size={13} className="text-accent-fg" /> : <Play size={13} />}{" "}
          {t("Look up")}
        </button>
      </div>
      {error && <ErrorBanner message={error} onClose={() => setError(null)} />}
      <WithHistory
        tabId={tabId}
        history={history}
        onPick={(p) => {
          setQuery(p.q);
          run(p.q);
        }}
        primary={(h) => h.payload.q}
        secondary={(h) => h.payload.summary}
      >
        <div className="min-h-0 flex-1 overflow-auto">
          {!hops && !loading && (
            <EmptyState icon={<Globe size={20} />} title={t("WHOIS")}>
              {t(
                "Asks whois.iana.org and follows the referrals to the registry and the registrar, so you see who holds a domain, IP range or AS number.",
              )}
            </EmptyState>
          )}
          {!hops && loading && (
            <div className="grid h-full place-items-center">
              <Spinner size={18} />
            </div>
          )}
          {hops && s && (
            <>
              {facts.length > 0 && (
                <div className="grid gap-8 border-b border-line p-4 lg:grid-cols-2">
                  <dl className="kv selectable">
                    {facts.map(([k, v]) => (
                      <div key={k} className="contents">
                        <dt>{t(k)}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="flex flex-col gap-5">
                    {s.nameServers.length > 0 && (
                      <div>
                        <div className="label mb-1.5">{t("Name servers")}</div>
                        <div className="mono selectable grid gap-0.5 text-[12.5px]">
                          {s.nameServers.map((n) => (
                            <span key={n}>{n}</span>
                          ))}
                        </div>
                      </div>
                    )}
                    {s.status.length > 0 && (
                      <div>
                        <div className="label mb-1.5">{t("Status")}</div>
                        <div className="flex flex-wrap gap-1">
                          {s.status.map((x) => (
                            <span key={x} className="badge">
                              {x}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
              {hops.map((hop, i) => {
                const isOpen = open.includes(i);
                return (
                  <div key={i} className="border-b border-line">
                    <div
                      className="pane-header sticky top-0 z-[1] cursor-pointer"
                      onClick={() => setOpen(isOpen ? open.filter((x) => x !== i) : [...open, i])}
                    >
                      <ChevronRight
                        size={12}
                        className={cn("text-subtle transition-transform", isOpen && "rotate-90")}
                      />
                      <span className="mono text-[12px]">{hop.server}</span>
                      <span className="text-[11px] text-subtle">
                        {i === 0 ? "IANA" : i === hops.length - 1 ? "most specific" : "referral"}
                      </span>
                      <span className="ml-auto" onClick={(e) => e.stopPropagation()}>
                        <CopyButton text={hop.response} />
                      </span>
                    </div>
                    {isOpen && (
                      <pre className="log selectable p-3 text-[12px]">{hop.response.trim()}</pre>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </div>
      </WithHistory>
    </>
  );
}
