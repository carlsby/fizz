import { describe, expect, it } from "vitest";
import { daysUntil, parseWhois } from "./whoisParse";

const verisign = `   Domain Name: GITHUB.COM
   Registrar: MarkMonitor Inc.
   Updated Date: 2024-09-07T09:16:32Z
   Creation Date: 2007-10-09T18:20:50Z
   Registry Expiry Date: 2026-10-09T18:20:50Z
   Domain Status: clientDeleteProhibited https://icann.org/epp#clientDeleteProhibited
   Domain Status: clientTransferProhibited https://icann.org/epp#clientTransferProhibited
   Name Server: DNS1.P08.NSONE.NET
   Name Server: NS-1283.AWSDNS-32.ORG
   DNSSEC: unsigned
>>> Last update of whois database: 2025-01-01T00:00:00Z <<<`;

const markmonitor = `Domain Name: github.com
Registrar: MarkMonitor, Inc.
Registrar Registration Expiration Date: 2026-10-09T00:00:00+0000
Registrant Organization: GitHub, Inc.
Registrant Country: US`;

const se = `# Copyright (c) 1997- The Swedish Internet Foundation.
state:            active
domain:           example.se
holder:           (not shown)
created:          2003-04-15
modified:         2024-03-01
expires:          2027-04-15
nserver:          ns1.example.se 192.0.2.1
nserver:          ns2.example.se
dnssec:           signed delegation
registrar:        Example Registrar AB`;

const arin = `NetRange:       8.8.8.0 - 8.8.8.255
CIDR:           8.8.8.0/24
NetName:        GOGL
OrgName:        Google LLC
Country:        US`;

describe("parseWhois", () => {
  it("prefers the registrar's own server over the registry", () => {
    const s = parseWhois([verisign, markmonitor]);
    expect(s.registrar).toBe("MarkMonitor, Inc.");
    expect(s.expires).toBe("2026-10-09T00:00:00+0000");
    expect(s.created).toBe("2007-10-09T18:20:50Z"); // only the registry had it
    expect(s.organization).toBe("GitHub, Inc.");
    expect(s.nameServers).toEqual(["dns1.p08.nsone.net", "ns-1283.awsdns-32.org"]);
    expect(s.status).toEqual(["clientDeleteProhibited", "clientTransferProhibited"]);
    expect(s.dnssec).toBe("unsigned");
  });

  it("reads ccTLD labels like .se", () => {
    const s = parseWhois([se]);
    expect(s).toMatchObject({
      registrar: "Example Registrar AB",
      created: "2003-04-15",
      updated: "2024-03-01",
      expires: "2027-04-15",
      dnssec: "signed delegation",
    });
    expect(s.nameServers).toEqual(["ns1.example.se", "ns2.example.se"]);
    expect(s.status).toEqual(["active"]);
  });

  it("reads IP allocations", () => {
    expect(parseWhois([arin])).toMatchObject({
      network: "8.8.8.0 - 8.8.8.255",
      netName: "GOGL",
      organization: "Google LLC",
      country: "US",
    });
  });

  it("counts days to expiry", () => {
    expect(daysUntil("2026-01-11T00:00:00Z", Date.parse("2026-01-01T00:00:00Z"))).toBe(10);
    expect(daysUntil("not a date")).toBeNull();
    expect(daysUntil(undefined)).toBeNull();
  });
});
