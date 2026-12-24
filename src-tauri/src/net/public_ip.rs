//! Public IP lookup. Only runs when the user asks; the services used are shown in the UI.

use crate::error::AppResult;
use serde::Serialize;
use std::collections::BTreeMap;
use std::time::Duration;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicIp {
    pub ipv4: Option<String>,
    pub ipv6: Option<String>,
    pub ipv4_error: Option<String>,
    pub ipv6_error: Option<String>,
    pub trace: BTreeMap<String, String>,
    pub sources: Vec<String>,
}

async fn fetch_text(client: &reqwest::Client, url: &str) -> Result<String, String> {
    let r = client.get(url).send().await.map_err(|e| e.to_string())?;
    if !r.status().is_success() {
        return Err(format!("HTTP {}", r.status()));
    }
    r.text().await.map(|t| t.trim().to_string()).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn public_ip_lookup() -> AppResult<PublicIp> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .user_agent(concat!("Bloop/", env!("CARGO_PKG_VERSION")))
        .build()?;
    let v4_url = "https://api.ipify.org";
    let v6_url = "https://api6.ipify.org";
    let trace_url = "https://www.cloudflare.com/cdn-cgi/trace";
    let (v4, v6, trace) = tokio::join!(fetch_text(&client, v4_url), fetch_text(&client, v6_url), fetch_text(&client, trace_url));
    let trace: BTreeMap<String, String> = trace
        .unwrap_or_default()
        .lines()
        .filter_map(|l| l.split_once('='))
        .filter(|(k, _)| matches!(*k, "ip" | "loc" | "colo" | "http" | "tls" | "warp" | "sni"))
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect();
    let (ipv4, ipv4_error) = match v4 {
        Ok(ip) => (Some(ip), None),
        Err(e) => (None, Some(e)),
    };
    let (ipv6, ipv6_error) = match v6 {
        Ok(ip) => (Some(ip), None),
        Err(_) => (None, Some("No IPv6 connectivity detected.".to_string())),
    };
    Ok(PublicIp {
        ipv4,
        ipv6,
        ipv4_error,
        ipv6_error,
        trace,
        sources: vec![v4_url.into(), v6_url.into(), trace_url.into()],
    })
}
