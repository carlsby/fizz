import { CopyButton } from "@/components/ui";
import type { DnsRecord } from "@/lib/ipc";
import { formatTtl } from "@/lib/utils";
import { t } from "@/i18n";

const TYPE_TONE: Record<string, string> = {
  A: "badge-accent",
  AAAA: "badge-accent",
  CNAME: "badge-info",
  MX: "badge-warn",
  TXT: "",
  NS: "badge-ok",
  SOA: "badge-ok",
  PTR: "badge-info",
  CAA: "badge-danger",
  SRV: "badge-warn",
};

export function RecordTable({
  records,
  showTtl = true,
}: {
  records: DnsRecord[];
  showTtl?: boolean;
}) {
  return (
    <table className="data-table">
      <thead>
        <tr>
          <th className="w-[28%]">{t("Name")}</th>
          <th className="w-[70px]">{t("Type")}</th>
          {showTtl && <th className="w-[110px]">{t("TTL")}</th>}
          <th>{t("Data")}</th>
          <th className="w-[36px]" />
        </tr>
      </thead>
      <tbody>
        {records.map((r, i) => (
          <tr key={i}>
            <td className="mono truncate text-[12px] text-muted" title={r.name}>
              {r.name}
            </td>
            <td>
              <span className={`badge ${TYPE_TONE[r.recordType] ?? ""}`}>{r.recordType}</span>
            </td>
            {showTtl && (
              <td className="mono text-[12px] text-muted" title={t("{n} seconds", { n: r.ttl })}>
                {r.ttl} <span className="text-subtle">· {formatTtl(r.ttl)}</span>
              </td>
            )}
            <td className="mono break-all text-[12px]">{r.data}</td>
            <td className="row-actions">
              <CopyButton text={r.data} size={13} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
