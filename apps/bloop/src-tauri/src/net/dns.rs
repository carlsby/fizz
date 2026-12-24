//! Native DNS lookups using the hickory resolver (no external programs).

use crate::error::{AppError, AppResult};
use crate::util::{validate_host, validate_ip};
use hickory_resolver::config::{NameServerConfig, NameServerConfigGroup, Protocol, ResolverConfig, ResolverOpts};
use hickory_resolver::error::ResolveErrorKind;
use hickory_resolver::proto::rr::{RData, Record, RecordType};
use hickory_resolver::{Name, TokioAsyncResolver};
use serde::{Deserialize, Serialize};
use std::net::{IpAddr, SocketAddr};
use std::str::FromStr;
use std::time::{Duration, Instant};

pub const SUPPORTED_TYPES: &[&str] = &["A", "AAAA", "CNAME", "MX", "TXT", "NS", "SOA", "PTR", "CAA", "SRV"];

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolverSpec {
    /// Display label, e.g. "Cloudflare".
    pub label: String,
    /// Empty for the system resolver configuration.
    #[serde(default)]
    pub servers: Vec<String>,
    #[serde(default)]
    pub port: Option<u16>,
    /// "udp" (default) or "tcp".
    #[serde(default)]
    pub protocol: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsQuery {
    pub name: String,
    pub record_type: String,
    pub resolver: ResolverSpec,
    pub timeout_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsRecord {
    pub name: String,
    pub record_type: String,
    pub ttl: u32,
    pub data: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsResult {
    pub query_name: String,
    pub record_type: String,
    pub method: String,
    pub environment: String,
    pub resolver: String,
    pub servers: Vec<String>,
    pub duration_ms: f64,
    pub status: String,
    pub records: Vec<DnsRecord>,
    pub raw: String,
    pub error: Option<String>,
}

/// DNS RCODE mnemonics as printed by dig.
fn rcode_name(code: u16) -> String {
    match code {
        0 => "NOERROR",
        1 => "FORMERR",
        2 => "SERVFAIL",
        3 => "NXDOMAIN",
        4 => "NOTIMP",
        5 => "REFUSED",
        _ => return format!("RCODE{code}"),
    }
    .to_string()
}

/// Converts an IP address into its reverse lookup (PTR) name.
pub fn reverse_name(ip: IpAddr) -> String {
    match ip {
        IpAddr::V4(v4) => {
            let o = v4.octets();
            format!("{}.{}.{}.{}.in-addr.arpa.", o[3], o[2], o[1], o[0])
        }
        IpAddr::V6(v6) => {
            let mut s = String::with_capacity(72);
            for b in v6.octets().iter().rev() {
                s.push_str(&format!("{:x}.{:x}.", b & 0xf, b >> 4));
            }
            s.push_str("ip6.arpa.");
            s
        }
    }
}

fn build_resolver(spec: &ResolverSpec, timeout: Duration) -> AppResult<(TokioAsyncResolver, Vec<String>)> {
    let mut opts = ResolverOpts::default();
    opts.timeout = timeout;
    opts.attempts = 2;
    opts.cache_size = 0; // always show fresh answers
    opts.use_hosts_file = false;
    opts.preserve_intermediates = true; // keep CNAME chains in answers
    opts.edns0 = true;
    opts.ndots = 0;

    if spec.servers.is_empty() {
        let (config, sys_opts) = hickory_resolver::system_conf::read_system_conf()
            .map_err(|e| AppError::Other(format!("Could not read the system DNS configuration: {e}")))?;
        let servers: Vec<String> = config.name_servers().iter().map(|ns| ns.socket_addr.ip().to_string()).collect();
        let mut dedup: Vec<String> = Vec::new();
        for s in servers {
            if !dedup.contains(&s) {
                dedup.push(s);
            }
        }
        opts.timeout = timeout;
        let _ = sys_opts;
        let resolver = TokioAsyncResolver::tokio(config, opts);
        return Ok((resolver, dedup));
    }

    let port = spec.port.unwrap_or(53);
    let protocol = match spec.protocol.as_deref() {
        Some("tcp") => Protocol::Tcp,
        _ => Protocol::Udp,
    };
    let mut group = NameServerConfigGroup::new();
    let mut labels = Vec::new();
    for s in &spec.servers {
        let ip = validate_ip(s)?;
        labels.push(ip.to_string());
        group.push(NameServerConfig {
            socket_addr: SocketAddr::new(ip, port),
            protocol,
            tls_dns_name: None,
            trust_negative_responses: true,
            bind_addr: None,
        });
    }
    let config = ResolverConfig::from_parts(None, vec![], group);
    Ok((TokioAsyncResolver::tokio(config, opts), labels))
}

fn record_to_dto(r: &Record) -> Option<DnsRecord> {
    let data = r.data()?;
    let text = match data {
        RData::TXT(txt) => txt
            .txt_data()
            .iter()
            .map(|d| format!("\"{}\"", String::from_utf8_lossy(d).replace('"', "\\\"")))
            .collect::<Vec<_>>()
            .join(" "),
        other => other.to_string(),
    };
    Some(DnsRecord {
        name: r.name().to_utf8(),
        record_type: r.record_type().to_string(),
        ttl: r.ttl(),
        data: text,
    })
}

pub async fn query(q: DnsQuery) -> AppResult<DnsResult> {
    let rtype_str = q.record_type.trim().to_ascii_uppercase();
    if !SUPPORTED_TYPES.contains(&rtype_str.as_str()) {
        return Err(AppError::Invalid(format!("Unsupported record type {rtype_str}.")));
    }
    let rtype = RecordType::from_str(&rtype_str).map_err(|_| AppError::Invalid("Unknown record type.".into()))?;
    let host = validate_host(&q.name)?;

    // PTR queries accept an IP address and convert it to the arpa name.
    let lookup_name = match (rtype, host.parse::<IpAddr>()) {
        (RecordType::PTR, Ok(ip)) => reverse_name(ip),
        (_, Ok(_)) if rtype != RecordType::PTR => {
            return Err(AppError::Invalid(format!(
                "\"{host}\" is an IP address. Use a PTR / reverse lookup for addresses."
            )))
        }
        _ => format!("{host}."),
    };
    let name = Name::from_str(&lookup_name).map_err(|e| AppError::Invalid(format!("Invalid name: {e}")))?;
    let timeout = Duration::from_millis(q.timeout_ms.unwrap_or(5000).clamp(500, 30_000));
    let (resolver, servers) = build_resolver(&q.resolver, timeout)?;

    let started = Instant::now();
    let outcome = resolver.lookup(name.clone(), rtype).await;
    let duration_ms = started.elapsed().as_secs_f64() * 1000.0;

    let mut raw = format!(
        ";; Bloop native resolver (hickory)\n;; Server: {}\n;; Query time: {:.1} ms\n\n;; QUESTION SECTION:\n;{}\t\tIN\t{}\n\n",
        if servers.is_empty() { "system".into() } else { servers.join(", ") },
        duration_ms,
        name,
        rtype_str
    );

    let (status, records, error) = match outcome {
        Ok(lookup) => {
            let records: Vec<DnsRecord> = lookup.record_iter().filter_map(record_to_dto).collect();
            raw.push_str(";; ANSWER SECTION:\n");
            for r in &records {
                raw.push_str(&format!("{}\t{}\tIN\t{}\t{}\n", r.name, r.ttl, r.record_type, r.data));
            }
            ("NOERROR".to_string(), records, None)
        }
        Err(e) => match e.kind() {
            ResolveErrorKind::NoRecordsFound { response_code, soa, .. } => {
                let code = rcode_name(u16::from(*response_code));
                raw.push_str(&format!(";; status: {code}, no {rtype_str} records\n"));
                let mut records = Vec::new();
                if let Some(soa) = soa {
                    if let Some(dto) = record_to_dto(&(*soa.clone()).into_record_of_rdata()) {
                        raw.push_str(&format!(";; AUTHORITY SECTION:\n{}\t{}\tIN\tSOA\t{}\n", dto.name, dto.ttl, dto.data));
                    }
                }
                records.clear();
                (code, records, None)
            }
            ResolveErrorKind::Timeout => {
                raw.push_str(";; connection timed out; no servers could be reached\n");
                ("TIMEOUT".to_string(), vec![], Some("The DNS server did not respond in time.".to_string()))
            }
            _ => {
                raw.push_str(&format!(";; error: {e}\n"));
                ("ERROR".to_string(), vec![], Some(e.to_string()))
            }
        },
    };

    Ok(DnsResult {
        query_name: host,
        record_type: rtype_str,
        method: "native".into(),
        environment: "Bloop (native)".into(),
        resolver: q.resolver.label.clone(),
        servers,
        duration_ms,
        status,
        records,
        raw,
        error,
    })
}

#[tauri::command]
pub async fn dns_query(query: DnsQuery) -> AppResult<DnsResult> {
    self::query(query).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reverse_names() {
        assert_eq!(reverse_name("1.2.3.4".parse().unwrap()), "4.3.2.1.in-addr.arpa.");
        assert!(reverse_name("2001:db8::1".parse().unwrap()).ends_with("8.b.d.0.1.0.0.2.ip6.arpa."));
        assert!(reverse_name("2001:db8::1".parse().unwrap()).starts_with("1.0.0.0."));
    }
}
