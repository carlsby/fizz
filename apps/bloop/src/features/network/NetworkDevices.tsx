import {
  Cpu,
  Gamepad2,
  HelpCircle,
  Info,
  Laptop,
  MonitorSmartphone,
  Pencil,
  Printer,
  RefreshCw,
  Router,
  Smartphone,
  Speaker,
  Tv,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ToolHeader } from "@/components/ToolHeader";
import { CopyButton, EmptyState, ErrorBanner, Notice, Spinner } from "@/components/ui";
import { useHistory } from "@/hooks/useHistory";
import { useTabState } from "@/hooks/useTabState";
import { errorMessage, netApi, type LanDevice, type LanScan } from "@/lib/ipc";
import { cn, formatMs, relativeTime } from "@/lib/utils";
import { useSettings } from "@/stores/settings";
import type { ToolProps } from "@/tools/registry";
import { t } from "@/i18n";

interface ScanRecord {
  devices: { ip: string; mac: string | null }[];
  network: string;
}

const ipNum = (ip: string) => ip.split(".").reduce((n, p) => n * 256 + Number(p), 0);
/** Devices are recognised by MAC when there is one (IPs change with DHCP). */
const deviceKey = (d: { ip: string; mac: string | null }) => d.mac ?? d.ip;

const KIND_ICON = {
  router: Router,
  computer: Laptop,
  phone: Smartphone,
  tv: Tv,
  speaker: Speaker,
  printer: Printer,
  console: Gamepad2,
  iot: Cpu,
  unknown: HelpCircle,
};

function DeviceIcon({ d }: { d: LanDevice }) {
  const Icon = KIND_ICON[d.kind] ?? MonitorSmartphone;
  return <Icon size={15} />;
}

/** Best name: yours, then what the device announced, then its network name, then the network card's maker. */
function displayName(d: LanDevice, nick?: string) {
  return (
    nick ?? d.name ?? d.hostname ?? (d.vendor ? t("{vendor} device", { vendor: d.vendor }) : null)
  );
}

/** Second line: model and maker, without repeating the name. */
function details(d: LanDevice, shown: string | null) {
  const maker = d.manufacturer ?? d.vendor;
  const parts = [
    d.model,
    maker && !d.model?.toLowerCase().includes(maker.toLowerCase().split(" ")[0] ?? "")
      ? maker
      : null,
  ];
  if (d.name && d.hostname && d.hostname !== shown) parts.push(d.hostname);
  return [...new Set(parts.filter((p): p is string => !!p && p !== shown))].join(" · ");
}

export default function NetworkDevices({ tabId }: ToolProps) {
  const [scan, setScan] = useTabState<LanScan | null>(tabId, "scan", null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const names = useSettings((s) => s.deviceNames);
  const setSetting = useSettings((s) => s.set);
  const history = useHistory<ScanRecord>("lan", 30);

  // Everything seen in earlier scans of the same network, to flag newcomers.
  const [known, setKnown] = useState<Set<string> | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await netApi.lanScan();
      const prior = new Set<string>();
      let priorScans = 0;
      for (const h of history.entries) {
        if (h.payload.network !== r.network) continue;
        priorScans++;
        for (const d of h.payload.devices) prior.add(deviceKey(d));
      }
      setKnown(priorScans ? prior : null);
      setScan(r);
      history.add(`${r.network} · ${r.devices.length} devices`, {
        network: r.network,
        devices: r.devices.map((d) => ({ ip: d.ip, mac: d.mac })),
      });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  // Scan when the tool opens for the first time.
  useEffect(() => {
    if (!scan) run();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const devices = useMemo(
    () => [...(scan?.devices ?? [])].sort((a, b) => ipNum(a.ip) - ipNum(b.ip)),
    [scan],
  );
  const rename = (d: LanDevice, value: string) => {
    const next = { ...names };
    const v = value.trim();
    if (v) next[deviceKey(d)] = v;
    else delete next[deviceKey(d)];
    setSetting("deviceNames", next);
    setEditing(null);
  };

  return (
    <>
      <ToolHeader toolId="lan" />
      <div className="toolbar">
        <button className="btn btn-primary h-[30px] px-3.5" onClick={run} disabled={loading}>
          {loading ? <Spinner size={13} className="text-accent-fg" /> : <RefreshCw size={13} />}{" "}
          {scan ? t("Scan again") : t("Scan network")}
        </button>
        {scan && (
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[12px]">
            <span className="badge badge-accent">
              {devices.length === 1 ? t("1 device") : t("{n} devices", { n: devices.length })}
            </span>
            <span className="badge" title={t("Network adapter")}>
              {scan.interface}
            </span>
            <span className="badge mono">{scan.network}</span>
            {scan.gateway && (
              <span className="badge mono" title={t("Router")}>
                {t("gw")} {scan.gateway}
              </span>
            )}
            <span className="text-subtle">
              {t("{n} addresses in {time}", { n: scan.scanned, time: formatMs(scan.durationMs) })}
            </span>
          </div>
        )}
        {history.entries[1] && (
          <span className="ml-auto text-[11.5px] text-subtle">
            {t("Previous scan")} {relativeTime(history.entries[1].createdAt)}
          </span>
        )}
      </div>
      {error && <ErrorBanner message={error} onClose={() => setError(null)} />}

      <div className="min-h-0 flex-1 overflow-auto">
        {!scan && loading && (
          <div className="grid h-full place-items-center">
            <div className="flex flex-col items-center gap-3 text-[12.5px] text-muted">
              <Spinner size={18} /> {t("Scanning your local network…")}
            </div>
          </div>
        )}
        {!scan && !loading && !error && (
          <EmptyState icon={<MonitorSmartphone size={20} />} title={t("Who is on your network?")}>
            {t(
              "Finds every device that shares your local network: computers, phones, TVs, printers and the router.",
            )}
          </EmptyState>
        )}
        {scan && (
          <>
            <table className="data-table selectable">
              <thead>
                <tr>
                  <th className="w-[36px]" />
                  <th>{t("Name")}</th>
                  <th className="w-[140px]">{t("IP address")}</th>
                  <th className="w-[200px]">{t("MAC address")}</th>
                  <th className="w-[90px]">{t("Ping")}</th>
                  <th className="w-[36px]" />
                </tr>
              </thead>
              <tbody>
                {devices.map((d) => {
                  const key = deviceKey(d);
                  const nick = names[key];
                  const isNew = known !== null && !d.isSelf && !known.has(key);
                  const shown = displayName(d, nick);
                  const sub = details(d, shown);
                  return (
                    <tr key={d.ip} className="group">
                      <td className={cn(d.isGateway || d.isSelf ? "text-accent" : "text-muted")}>
                        <DeviceIcon d={d} />
                      </td>
                      <td className="text-[12.5px]">
                        {editing === key ? (
                          <input
                            className="input h-[24px] w-full max-w-[260px]"
                            defaultValue={shown ?? ""}
                            autoFocus
                            placeholder={t("Name this device")}
                            onBlur={(e) => rename(d, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") rename(d, e.currentTarget.value);
                              if (e.key === "Escape") setEditing(null);
                            }}
                          />
                        ) : (
                          <div className="flex min-w-0 items-center gap-2">
                            <div className="flex min-w-0 flex-col">
                              <span className={cn("truncate", !shown && "text-subtle")}>
                                {shown ?? t("Unknown device")}
                              </span>
                              {sub && (
                                <span className="truncate text-[11.5px] text-subtle">{sub}</span>
                              )}
                            </div>
                            {d.isSelf && (
                              <span className="badge badge-accent h-[17px] text-[10.5px]">
                                {t("This computer")}
                              </span>
                            )}
                            {d.isGateway && (
                              <span className="badge badge-accent h-[17px] text-[10.5px]">
                                {t("Router")}
                              </span>
                            )}
                            {isNew && (
                              <span
                                className="badge badge-warn h-[17px] text-[10.5px]"
                                title={t("Not seen in earlier scans of this network")}
                              >
                                {t("New")}
                              </span>
                            )}
                            {!d.isSelf && (
                              <button
                                className="icon-btn h-5 w-5 opacity-0 group-hover:opacity-100"
                                title={t("Rename")}
                                onClick={() => setEditing(key)}
                              >
                                <Pencil size={11} />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="mono text-[12px]">{d.ip}</td>
                      <td className="mono text-[12px]">
                        {d.mac ?? <span className="text-subtle">—</span>}
                        {d.randomizedMac && (
                          <span
                            className="badge ml-1.5 h-[17px] text-[10.5px]"
                            title={t(
                              "Private (randomised) address — typical for phones and laptops",
                            )}
                          >
                            {t("private")}
                          </span>
                        )}
                      </td>
                      <td className="text-[12px]">
                        {d.repliedToPing ? (
                          <span
                            className={cn(
                              "mono",
                              (d.latencyMs ?? 0) > 100 ? "text-warn" : "text-muted",
                            )}
                          >
                            {d.isSelf ? "—" : `${d.latencyMs} ms`}
                          </span>
                        ) : (
                          <span
                            className="text-subtle"
                            title={t(
                              "Found in the ARP table but did not answer ping (many devices block it)",
                            )}
                          >
                            {t("no reply")}
                          </span>
                        )}
                      </td>
                      <td className="row-actions">
                        <CopyButton text={d.ip} size={12} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="p-3">
              <Notice icon={<Info size={14} className="mt-px shrink-0 text-info" />}>
                {t(
                  "Every address in {network} gets a ping, then the system ARP table is read, so devices that block ping still appear. Sleeping phones may not answer until they wake up. Names come from the devices themselves (mDNS and UPnP) and from Windows; makers from the IEEE register of network card makers. Rename a device to remember it.",
                  { network: scan.network },
                )}
                {scan.truncated && (
                  <>
                    {" "}
                    {t(
                      "Your subnet is larger than /22, so only the /24 around this computer was scanned.",
                    )}
                  </>
                )}
              </Notice>
            </div>
          </>
        )}
      </div>
    </>
  );
}
