import { Globe2, RefreshCw, Wifi } from "lucide-react";
import { useState } from "react";
import { ToolHeader } from "@/components/ToolHeader";
import { CopyButton, EmptyState, ErrorBanner, Notice, Spinner } from "@/components/ui";
import { useTabState } from "@/hooks/useTabState";
import { errorMessage, netApi, type PublicIp as PublicIpResult } from "@/lib/ipc";
import { useWorkspace } from "@/stores/workspace";
import type { ToolProps } from "@/tools/registry";
import { t } from "@/i18n";

export default function PublicIp({ tabId }: ToolProps) {
  const [result, setResult] = useTabState<PublicIpResult | null>(tabId, "result", null);
  const [at, setAt] = useTabState<number | null>(tabId, "at", null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const openTool = useWorkspace((s) => s.openTool);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      setResult(await netApi.publicIp());
      setAt(Date.now());
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const Big = ({
    label,
    value,
    err,
  }: {
    label: string;
    value: string | null;
    err: string | null;
  }) => (
    <div className="flex flex-col gap-1 border-b border-line py-5">
      <span className="label">{label}</span>
      {value ? (
        <div className="flex items-center gap-2">
          <span className="mono selectable text-[26px] font-medium tracking-[-0.02em]">
            {value}
          </span>
          <CopyButton text={value} />
          <button
            className="btn btn-ghost btn-sm"
            onClick={() =>
              openTool("dns", { state: { name: value, type: "PTR", autorun: Date.now() } })
            }
          >
            {t("Reverse DNS")}
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => openTool("whois", { state: { query: value, autorun: Date.now() } })}
          >
            {t("WHOIS")}
          </button>
        </div>
      ) : (
        <span className="text-[13px] text-subtle">{err ?? "—"}</span>
      )}
    </div>
  );

  return (
    <>
      <ToolHeader toolId="public-ip" />
      <div className="toolbar">
        <button className="btn btn-primary" onClick={run} disabled={loading}>
          {loading ? <Spinner size={13} className="text-accent-fg" /> : <RefreshCw size={13} />}{" "}
          {result ? "Check again" : "Check public IP"}
        </button>
        {at && (
          <span className="text-[12px] text-subtle">
            {t("Checked")} {new Date(at).toLocaleTimeString()}
          </span>
        )}
      </div>
      {error && <ErrorBanner message={error} onClose={() => setError(null)} />}
      <div className="min-h-0 flex-1 overflow-auto px-6">
        {!result && !loading && (
          <EmptyState icon={<Wifi size={20} />} title={t("What is my public IP?")}>
            {t(
              "Nothing is sent until you press the button. Bloop asks two public services to echo the address your traffic comes from.",
            )}
          </EmptyState>
        )}
        {result && (
          <div className="mx-auto max-w-[760px]">
            <Big label={t("IPv4")} value={result.ipv4} err={result.ipv4Error} />
            <Big label={t("IPv6")} value={result.ipv6} err={result.ipv6Error} />
            {Object.keys(result.trace).length > 0 && (
              <div className="border-b border-line py-5">
                <div className="label mb-2 flex items-center gap-1.5">
                  <Globe2 size={11} /> {t("Edge details (Cloudflare trace)")}
                </div>
                <dl className="kv selectable">
                  {result.trace.loc && (
                    <>
                      <dt>{t("Country")}</dt>
                      <dd>{result.trace.loc}</dd>
                    </>
                  )}
                  {result.trace.colo && (
                    <>
                      <dt>{t("Nearest Cloudflare PoP")}</dt>
                      <dd>{result.trace.colo}</dd>
                    </>
                  )}
                  {result.trace.http && (
                    <>
                      <dt>{t("HTTP")}</dt>
                      <dd>{result.trace.http}</dd>
                    </>
                  )}
                  {result.trace.tls && (
                    <>
                      <dt>{t("TLS")}</dt>
                      <dd>{result.trace.tls}</dd>
                    </>
                  )}
                  {result.trace.warp && (
                    <>
                      <dt>{t("WARP")}</dt>
                      <dd>{result.trace.warp}</dd>
                    </>
                  )}
                </dl>
              </div>
            )}
            <div className="py-5">
              <Notice>
                {t("Services contacted:")}{" "}
                {result.sources.map((s) => (
                  <span key={s} className="mono mr-2">
                    {s.replace("https://", "")}
                  </span>
                ))}
              </Notice>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
