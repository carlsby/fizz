import { Play, Search } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { RecordTable } from "./RecordTable";
import {
  isIp,
  parseNslookup,
  RECORD_TYPES,
  RESOLVERS,
  resolverServer,
  resolverSpec,
} from "./resolvers";
import { HistoryButton, WithHistory } from "@/components/HistoryPanel";
import { ToolHeader } from "@/components/ToolHeader";
import { CopyButton, EmptyState, ErrorBanner, Segmented, Spinner } from "@/components/ui";
import { useHistory } from "@/hooks/useHistory";
import { useTabState } from "@/hooks/useTabState";
import { dnsApi, errorMessage, type DnsRecord, type ExecEnv } from "@/lib/ipc";
import { cn, formatMs } from "@/lib/utils";
import { useSettings } from "@/stores/settings";
import type { ToolProps } from "@/tools/registry";
import { t } from "@/i18n";

type Method = "native" | "nslookup" | "resolve-dnsname";

/** nslookup and Resolve-DnsName always run in Windows PowerShell. */
const WINDOWS: ExecEnv = { kind: "powershell" };

const METHODS: { value: Method; label: string; title: string }[] = [
  { value: "native", label: "Native", title: "Bloop's built-in resolver" },
  { value: "nslookup", label: "nslookup", title: "Runs nslookup.exe" },
  {
    value: "resolve-dnsname",
    label: "Resolve-DnsName",
    title: "Runs the Resolve-DnsName PowerShell cmdlet",
  },
];

export interface LookupResult {
  key: string;
  type: string;
  method: Method;
  environment: string;
  resolver: string;
  servers: string[];
  status: string;
  durationMs: number;
  records: DnsRecord[];
  raw: string;
  command?: string;
  error: string | null;
  parsed: boolean;
  ttlKnown: boolean;
}

interface HistoryPayload {
  name: string;
  type: string;
  resolver: string;
  custom: string;
  method: Method;
  env: string;
  status: string;
  count: number;
  ms: number;
}

export default function DnsLookup({ tabId }: ToolProps) {
  const defaults = useSettings();
  const [name, setName] = useTabState(tabId, "name", "");
  const [type, setType] = useTabState<string>(tabId, "type", "ALL");
  const [resolver, setResolver] = useTabState(tabId, "resolver", defaults.dnsResolver);
  const [custom, setCustom] = useTabState(tabId, "custom", defaults.dnsCustomServer);
  const [method, setMethod] = useTabState<Method>(tabId, "method", "native");
  const [view, setView] = useTabState<"formatted" | "raw">(tabId, "view", "formatted");
  const [results, setResults] = useTabState<LookupResult[]>(tabId, "results", []);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const history = useHistory<HistoryPayload>("dns", 80);
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  const run = useCallback(
    async (
      override?: Partial<{
        name: string;
        type: string;
        resolver: string;
        custom: string;
        method: Method;
      }>,
    ) => {
      const q = (override?.name ?? name)
        .trim()
        .replace(/^https?:\/\//, "")
        .replace(/\/.*$/, "");
      const m = override?.method ?? method;
      const res = override?.resolver ?? resolver;
      const cus = override?.custom ?? custom;
      let t = override?.type ?? type;
      if (!q) {
        inputRef.current?.focus();
        return;
      }
      if (isIp(q) && t !== "PTR") {
        t = "PTR";
        setType("PTR");
      }
      if (override?.name) setName(override.name);
      const id = ++seq.current;
      setLoading(true);
      setError(null);
      const types =
        t === "ALL" ? (isIp(q) ? ["PTR"] : RECORD_TYPES.filter((x) => x !== "PTR")) : [t];
      try {
        const out = await Promise.all(
          types.map(async (rt): Promise<LookupResult> => {
            if (m === "native") {
              const r = await dnsApi.query(q, rt, resolverSpec(res, cus), defaults.dnsTimeoutMs);
              return {
                key: rt,
                type: rt,
                method: m,
                environment: r.environment,
                resolver: r.resolver,
                servers: r.servers,
                status: r.status,
                durationMs: r.durationMs,
                records: r.records,
                raw: r.raw,
                error: r.error,
                parsed: true,
                ttlKnown: true,
              };
            }
            const server = resolverServer(res, cus);
            const r = await dnsApi.cli(m, WINDOWS, q, rt, server);
            const records = r.parsed ? r.records : parseNslookup(r.raw, rt, q);
            return {
              key: rt,
              type: rt,
              method: m,
              environment: r.environment,
              resolver: server ? `${resolverSpec(res, cus).label}` : "System default",
              servers: server ? [server] : [],
              status: r.error ? "ERROR" : records.length ? "NOERROR" : "NO ANSWER",
              durationMs: r.durationMs,
              records,
              raw: [r.raw, r.stderr].filter(Boolean).join("\n"),
              command: r.command,
              error: r.error,
              parsed: r.parsed,
              ttlKnown: m !== "nslookup",
            };
          }),
        );
        if (id !== seq.current) return;
        setResults(out);
        const count = out.reduce((n, r) => n + r.records.length, 0);
        history.add(`${q} ${t} ${m} ${res}`, {
          name: q,
          type: t,
          resolver: res,
          custom: cus,
          method: m,
          env: "windows",
          status: out.length === 1 ? out[0].status : `${count} records`,
          count,
          ms: Math.max(...out.map((r) => r.durationMs)),
        });
      } catch (e) {
        if (id === seq.current) {
          setError(errorMessage(e));
          setResults([]);
        }
      } finally {
        if (id === seq.current) setLoading(false);
      }
    },
    [
      name,
      type,
      resolver,
      custom,
      method,
      defaults.dnsTimeoutMs,
      history,
      setError,
      setLoading,
      setName,
      setResults,
      setType,
    ],
  );

  // Lookups started from Home or the palette arrive as tab state with an autorun stamp.
  const [autorun, setAutorun] = useTabState(tabId, "autorun", 0);
  useEffect(() => {
    if (!autorun) return;
    setAutorun(0);
    run();
  }, [autorun]); // eslint-disable-line react-hooks/exhaustive-deps

  const allRecords = results.flatMap((r) => r.records);
  const raw = results.map((r) => (r.command ? `$ ${r.command}\n` : "") + r.raw).join("\n\n");

  const main = (
    <div className="flex min-h-0 flex-1 flex-col">
      {error && <ErrorBanner message={error} onClose={() => setError(null)} />}
      {results.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-2">
          <span className="badge badge-accent">
            {results[0].method === "native" ? "Native resolver" : results[0].method}
          </span>
          <span className="badge" title={t("Where the query ran")}>
            {results[0].method === "native" ? t("Bloop native resolver") : results[0].environment}
          </span>
          <span className="badge" title={results[0].servers.join(", ")}>
            {t(results[0].resolver)}
            {results[0].servers.length ? ` · ${results[0].servers[0]}` : ""}
          </span>
          {results.length === 1 && (
            <span
              className={cn(
                "badge",
                results[0].status === "NOERROR"
                  ? "badge-ok"
                  : results[0].status === "NXDOMAIN"
                    ? "badge-danger"
                    : "badge-warn",
              )}
            >
              {results[0].status}
            </span>
          )}
          <span className="badge">{formatMs(Math.max(...results.map((r) => r.durationMs)))}</span>
          <span className="badge">
            {allRecords.length === 1 ? t("1 record") : t("{n} records", { n: allRecords.length })}
          </span>
          <div className="ml-auto flex items-center gap-1.5">
            <Segmented
              value={view}
              onChange={setView}
              options={[
                { value: "formatted", label: t("Formatted") },
                { value: "raw", label: t("Raw") },
              ]}
            />
            <CopyButton
              text={() =>
                view === "raw"
                  ? raw
                  : allRecords
                      .map((r) => `${r.name}\t${r.ttl}\tIN\t${r.recordType}\t${r.data}`)
                      .join("\n")
              }
              label={t("Copy")}
              className="btn-sm"
            />
          </div>
        </div>
      )}
      <div className="relative min-h-0 flex-1 overflow-auto">
        {loading && results.length === 0 && (
          <div className="grid h-full place-items-center">
            <Spinner size={18} />
          </div>
        )}
        {!loading && results.length === 0 && !error && (
          <EmptyState icon={<Search size={20} />} title={t("Look up DNS records")}>
            {t(
              "Enter a domain or an IP address. All record types are queried by default; pick one type to narrow it down.",
            )}
          </EmptyState>
        )}
        {results.length > 0 && view === "raw" && <pre className="log selectable p-3">{raw}</pre>}
        {results.length > 0 && view === "formatted" && (
          <div>
            {results.map((r) => (
              <div key={r.key}>
                {results.length > 1 && (
                  <div className="flex items-center gap-2 border-b border-line bg-sunken px-3 py-1.5">
                    <span className="text-[12px] font-semibold">{r.type}</span>
                    <span
                      className={cn("badge", r.status === "NOERROR" ? "badge-ok" : "badge-warn")}
                    >
                      {r.status}
                    </span>
                    <span className="text-[11.5px] text-subtle">{formatMs(r.durationMs)}</span>
                  </div>
                )}
                {r.error && (
                  <div className="border-b border-line px-3 py-2 text-[12px] text-danger selectable whitespace-pre-wrap">
                    {r.error}
                  </div>
                )}
                {r.records.length > 0 ? (
                  <RecordTable records={r.records} showTtl={r.ttlKnown} />
                ) : (
                  !r.error && (
                    <div className="border-b border-line px-3 py-2.5 text-[12px] text-subtle">
                      {t("No")} {r.type} {t("records returned")}
                      {r.status !== "NOERROR" ? ` (${r.status})` : ""}.
                    </div>
                  )
                )}
                {!r.parsed && r.records.length > 0 && (
                  <div className="px-3 py-1.5 text-[11px] text-subtle">
                    {t(
                      "Parsed from nslookup output on a best-effort basis; TTLs are not reported by nslookup. Check the Raw view for the exact output.",
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <ToolHeader toolId="dns">
        <HistoryButton tabId={tabId} />
      </ToolHeader>
      <div className="toolbar">
        <div className="flex h-[30px] min-w-[220px] flex-1 items-center gap-2 rounded-ui border border-line bg-panel px-2.5 focus-within:border-accent-line focus-within:shadow-[0_0_0_3px_var(--accent-soft)]">
          <Search size={14} className="text-subtle" />
          <input
            ref={inputRef}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && run()}
            placeholder={t("example.com or 1.1.1.1")}
            spellCheck={false}
            className="mono min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-subtle"
            autoFocus
          />
        </div>
        <select
          className="select h-[30px]"
          value={resolver}
          onChange={(e) => setResolver(e.target.value)}
          title={t("Resolver")}
        >
          {RESOLVERS.map((r) => (
            <option key={r.id} value={r.id}>
              {t(r.label)}
              {r.servers[0] ? ` (${r.servers[0]})` : ""}
            </option>
          ))}
        </select>
        {resolver === "custom" && (
          <input
            className="input input-mono h-[30px] w-[150px]"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder={t("Server IP")}
            spellCheck={false}
          />
        )}
        <button
          className="btn btn-primary h-[30px] px-3.5"
          onClick={() => run()}
          disabled={loading}
        >
          {loading ? <Spinner size={13} className="text-accent-fg" /> : <Play size={13} />}{" "}
          {t("Look up")}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-1.5">
        <div className="seg">
          {["ALL", ...RECORD_TYPES].map((rt) => (
            <button
              key={rt}
              aria-pressed={type === rt}
              onClick={() => {
                setType(rt);
                if (name.trim()) run({ type: rt });
              }}
              title={
                rt === "ALL"
                  ? t("Query all record types (except PTR)")
                  : t("{type} records", { type: rt })
              }
            >
              {rt === "ALL" ? t("All") : rt}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className="label">{t("Method")}</span>
          <Segmented
            value={method}
            onChange={setMethod}
            options={METHODS.map((m) => ({
              ...m,
              label: m.value === "native" ? t(m.label) : m.label,
              title: t(m.title),
            }))}
          />
        </div>
      </div>
      <WithHistory
        tabId={tabId}
        history={history}
        onPick={(p) => {
          // Older entries may name dig, which ran in WSL; replay those with the native resolver.
          const m: Method = METHODS.some((x) => x.value === p.method) ? p.method : "native";
          setType(p.type);
          setResolver(p.resolver);
          setCustom(p.custom);
          setMethod(m);
          run({ ...p, method: m });
        }}
        primary={(h) => h.payload.name}
        badge={(h) => (
          <span className="badge h-[17px] shrink-0 text-[10.5px]">
            {h.payload.type === "ALL" ? "All" : h.payload.type}
          </span>
        )}
        secondary={(h) =>
          `${h.payload.method} · ${t(RESOLVERS.find((r) => r.id === h.payload.resolver)?.label ?? h.payload.resolver)} · ${h.payload.status}`
        }
        empty={t("Queries you run are saved here.")}
      >
        {main}
      </WithHistory>
    </>
  );
}
