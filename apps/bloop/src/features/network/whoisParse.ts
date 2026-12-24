/**
 * Pulls the common fields out of WHOIS text. Registries all use different labels
 * (gTLDs "Registry Expiry Date", .se "expires", RIPE "inetnum"…), so each field
 * lists the labels seen in the wild. The most specific server (last hop) wins.
 */

export interface WhoisSummary {
  registrar?: string;
  created?: string;
  updated?: string;
  expires?: string;
  nameServers: string[];
  status: string[];
  dnssec?: string;
  /** IP and AS lookups */
  network?: string;
  netName?: string;
  organization?: string;
  country?: string;
}

const FIELDS: Record<Exclude<keyof WhoisSummary, "nameServers" | "status">, string[]> = {
  registrar: ["registrar", "sponsoring registrar", "registrar name"],
  created: [
    "creation date",
    "created",
    "registered on",
    "registration time",
    "registered",
    "domain registration date",
    "created on",
  ],
  updated: [
    "updated date",
    "last updated",
    "modified",
    "changed",
    "last-update",
    "last modified",
    "updated",
  ],
  expires: [
    "registry expiry date",
    "registrar registration expiration date",
    "expiry date",
    "expires",
    "expiration date",
    "paid-till",
    "expires on",
    "expire date",
  ],
  dnssec: ["dnssec"],
  network: ["netrange", "inetnum", "inet6num", "cidr", "route"],
  netName: ["netname", "net name"],
  organization: [
    "orgname",
    "org-name",
    "organization",
    "registrant organization",
    "owner",
    "descr",
  ],
  country: ["country", "registrant country"],
};
const NS = ["name server", "nserver", "nameserver", "name servers"];
const STATUS = ["domain status", "status", "state"];

function pairs(text: string): [string, string][] {
  const out: [string, string][] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("%") || line.startsWith("#") || line.startsWith(">>>")) continue;
    const m = /^([A-Za-z][A-Za-z0-9 ._/-]{1,48}?):\s*(.*)$/.exec(line);
    if (m?.[1] && m[2]) out.push([m[1].trim().toLowerCase(), m[2].trim()]);
  }
  return out;
}

export function parseWhois(responses: string[]): WhoisSummary {
  const summary: WhoisSummary = { nameServers: [], status: [] };
  // Most specific response first; only fill fields still missing from earlier (less specific) ones.
  for (const text of [...responses].reverse()) {
    const kv = pairs(text);
    for (const [field, labels] of Object.entries(FIELDS) as [keyof typeof FIELDS, string[]][]) {
      if (summary[field]) continue;
      for (const label of labels) {
        const hit = kv.find(([k]) => k === label);
        if (hit) {
          summary[field] = hit[1];
          break;
        }
      }
    }
    if (!summary.nameServers.length) {
      const ns = kv
        .filter(([k]) => NS.includes(k))
        .map(([, v]) => (v.split(/\s+/)[0] ?? "").toLowerCase().replace(/\.$/, ""));
      summary.nameServers = [...new Set(ns)];
    }
    if (!summary.status.length) {
      // "clientTransferProhibited https://icann.org/epp#…" → keep just the code.
      const st = kv.filter(([k]) => STATUS.includes(k)).map(([, v]) => v.split(/\s+/)[0] ?? "");
      summary.status = [...new Set(st)];
    }
  }
  return summary;
}

/** Days until the expiry date, or null when it cannot be parsed. */
export function daysUntil(date: string | undefined, now = Date.now()): number | null {
  if (!date) return null;
  const t = Date.parse(date.replace(/ UTC$/, "Z"));
  return Number.isNaN(t) ? null : Math.floor((t - now) / 86_400_000);
}
