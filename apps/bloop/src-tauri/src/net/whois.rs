//! WHOIS over TCP port 43, following referrals from IANA to the registry and registrar.

use crate::error::{AppError, AppResult};
use crate::util::{decode_output, validate_host};
use serde::Serialize;
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WhoisHop {
    pub server: String,
    pub response: String,
}

fn validate_whois_server(s: &str) -> Option<String> {
    let s = s.trim().trim_start_matches("whois://").trim_end_matches('/');
    let host = s.split(':').next()?;
    validate_host(host).ok()
}

async fn query_server(server: &str, query: &str) -> AppResult<String> {
    let mut stream = tokio::time::timeout(Duration::from_secs(8), TcpStream::connect((server, 43)))
        .await
        .map_err(|_| AppError::Timeout(format!("Connecting to {server}:43 timed out.")))?
        .map_err(|e| AppError::Network(format!("Could not connect to {server}:43: {e}")))?;
    // Verisign's registry needs "=" to return a single exact match.
    let line = if server.eq_ignore_ascii_case("whois.verisign-grs.com") { format!("={query}\r\n") } else { format!("{query}\r\n") };
    stream.write_all(line.as_bytes()).await?;
    let mut buf = Vec::new();
    tokio::time::timeout(Duration::from_secs(12), stream.read_to_end(&mut buf))
        .await
        .map_err(|_| AppError::Timeout(format!("{server} did not finish responding.")))??;
    if buf.len() > 1024 * 1024 {
        buf.truncate(1024 * 1024);
    }
    Ok(decode_output(&buf))
}

fn find_referral(text: &str) -> Option<String> {
    for line in text.lines() {
        let l = line.trim();
        let lower = l.to_ascii_lowercase();
        for key in ["refer:", "whois:", "registrar whois server:", "referralserver:"] {
            if let Some(rest) = lower.strip_prefix(key) {
                let value = l[l.len() - rest.len()..].trim();
                if let Some(s) = validate_whois_server(value) {
                    return Some(s);
                }
            }
        }
    }
    None
}

#[tauri::command]
pub async fn whois_lookup(query: String) -> AppResult<Vec<WhoisHop>> {
    let q = validate_host(&query)?;
    let mut hops = Vec::new();
    let mut server = "whois.iana.org".to_string();
    for step in 0..3 {
        let response = query_server(&server, &q).await?;
        let mut next = find_referral(&response);
        // IANA answers some names itself without a referral; ask it about the TLD instead.
        if next.is_none() && step == 0 && q.parse::<std::net::IpAddr>().is_err() {
            if let Some(tld) = q.rsplit('.').next().filter(|t| *t != q) {
                if let Ok(tld_info) = query_server("whois.iana.org", tld).await {
                    next = find_referral(&tld_info);
                }
            }
        }
        hops.push(WhoisHop { server: server.clone(), response });
        match next {
            Some(n) if !hops.iter().any(|h| h.server.eq_ignore_ascii_case(&n)) => server = n,
            _ => break,
        }
    }
    Ok(hops)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_referrals() {
        assert_eq!(find_referral("domain: COM\nrefer:        whois.verisign-grs.com\n").as_deref(), Some("whois.verisign-grs.com"));
        assert_eq!(find_referral("   Registrar WHOIS Server: whois.markmonitor.com\n").as_deref(), Some("whois.markmonitor.com"));
        assert_eq!(find_referral("nothing here"), None);
    }
}
