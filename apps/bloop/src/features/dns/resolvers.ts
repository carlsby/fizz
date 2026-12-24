import type { DnsRecord, ResolverSpec } from "@/lib/ipc";

export const RECORD_TYPES = [
  "A",
  "AAAA",
  "CNAME",
  "MX",
  "TXT",
  "NS",
  "SOA",
  "PTR",
  "CAA",
  "SRV",
] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

export interface ResolverDef {
  id: string;
  label: string;
  servers: string[];
  note?: string;
}

export const RESOLVERS: [ResolverDef, ...ResolverDef[]] = [
  {
    id: "system",
    label: "System default",
    servers: [],
    note: "Uses the DNS servers configured in Windows",
  },
  { id: "cloudflare", label: "Cloudflare", servers: ["1.1.1.1", "1.0.0.1"] },
  { id: "google", label: "Google", servers: ["8.8.8.8", "8.8.4.4"] },
  { id: "quad9", label: "Quad9", servers: ["9.9.9.9", "149.112.112.112"] },
  { id: "opendns", label: "OpenDNS", servers: ["208.67.222.222", "208.67.220.220"] },
  { id: "custom", label: "Custom server", servers: [] },
];

export function resolverSpec(id: string, custom: string): ResolverSpec {
  const def = RESOLVERS.find((r) => r.id === id) ?? RESOLVERS[0];
  if (def.id === "custom") {
    const servers = custom
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    return { label: servers.length ? `Custom (${servers.join(", ")})` : "Custom", servers };
  }
  return { label: def.label, servers: def.servers };
}

/** The single server address handed to nslookup/dig/Resolve-DnsName (null = system default). */
export function resolverServer(id: string, custom: string): string | null {
  return resolverSpec(id, custom).servers[0] ?? null;
}

export const IP_RE = /^(?:\d{1,3}\.){3}\d{1,3}$|^[0-9a-f:]+:[0-9a-f:.]*$/i;
export const isIp = (s: string) => IP_RE.test(s.trim());

const IPV4 = /\b(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}\b/g;
const IPV6 =
  /\b(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{0,4}\b|\b(?:[0-9a-f]{1,4}:){1,7}:(?:[0-9a-f]{1,4})?\b/gi;

/**
 * Best-effort parser for nslookup output. nslookup prints localized labels on
 * Windows, so A/AAAA answers are taken structurally: the first block describes
 * the server, the remaining text holds the answer. TTLs are not shown by nslookup.
 */
export function parseNslookup(raw: string, type: string, name: string): DnsRecord[] {
  const text = raw.replace(/\r/g, "");
  const blocks = text.split(/\n\s*\n/);
  const answer = blocks.slice(1).join("\n");
  const out: DnsRecord[] = [];
  const push = (data: string, t = type) => out.push({ name, recordType: t, ttl: 0, data });
  if (type === "A") (answer.match(IPV4) ?? []).forEach((ip) => push(ip));
  else if (type === "AAAA")
    (answer.match(IPV6) ?? [])
      .filter((x) => x.includes(":") && x.length > 3)
      .forEach((ip) => push(ip));
  else {
    for (const line of answer.split("\n")) {
      const m = line.match(/=\s*(.+)$/);
      if (!m) continue;
      const v = (m[1] ?? "").trim();
      if (type === "MX") {
        const pref = line.match(/=\s*(\d+)\s*,/);
        const ex = line.match(/=\s*([^\s,=]+)\s*$/);
        if (pref && ex) push(`${pref[1]} ${ex[1]}`);
      } else if (type === "TXT") {
        // value is on following lines in quotes
      } else if (["NS", "CNAME", "PTR"].includes(type)) push(v);
      else push(v);
    }
    if (type === "TXT") (answer.match(/"[^"]*"/g) ?? []).forEach((q) => push(q));
  }
  return out;
}
