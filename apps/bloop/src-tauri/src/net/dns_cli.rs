//! DNS lookups through system tools (nslookup, dig, Resolve-DnsName) in the
//! selected execution environment. Arguments are validated and passed as a vector.

use crate::env::ExecEnv;
use crate::error::{AppError, AppResult};
use crate::net::dns::{DnsRecord, SUPPORTED_TYPES};
use crate::process::{run_capture, ProcessSpec};
use crate::util::{ps_encode, ps_quote, validate_host, validate_ip};
use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliQuery {
    pub method: String,
    pub env: ExecEnv,
    pub name: String,
    pub record_type: String,
    pub server: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CliResult {
    pub method: String,
    pub environment: String,
    pub command: String,
    pub raw: String,
    pub stderr: String,
    pub exit_code: Option<i32>,
    pub duration_ms: f64,
    pub parsed: bool,
    pub records: Vec<DnsRecord>,
    pub error: Option<String>,
}

/// Parses the ANSWER section of `dig` output.
pub fn parse_dig(out: &str) -> Vec<DnsRecord> {
    let mut records = Vec::new();
    let mut in_answer = false;
    for line in out.lines() {
        let l = line.trim();
        if l.starts_with(";; ANSWER SECTION") {
            in_answer = true;
            continue;
        }
        if in_answer {
            if l.is_empty() || l.starts_with(";;") {
                break;
            }
            let parts: Vec<&str> = l.split_whitespace().collect();
            if parts.len() >= 5 {
                records.push(DnsRecord {
                    name: parts[0].to_string(),
                    ttl: parts[1].parse().unwrap_or(0),
                    record_type: parts[3].to_string(),
                    data: parts[4..].join(" "),
                });
            }
        }
    }
    records
}

const RESOLVE_DNSNAME_SCRIPT: &str = r#"
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
function Get-Data($r) {
  switch ($r.Type.ToString()) {
    'A' { return $r.IPAddress }
    'AAAA' { return $r.IPAddress }
    'CNAME' { return $r.NameHost }
    'PTR' { return $r.NameHost }
    'NS' { return $r.NameHost }
    'MX' { return "$($r.Preference) $($r.NameExchange)" }
    'TXT' { return (($r.Strings | ForEach-Object { '"' + $_ + '"' }) -join ' ') }
    'SOA' { return "$($r.PrimaryServer) $($r.NameAdministrator) $($r.SerialNumber) $($r.TimeToZoneRefresh) $($r.TimeToZoneFailureRetry) $($r.TimeToExpiration) $($r.DefaultTTL)" }
    'SRV' { return "$($r.Priority) $($r.Weight) $($r.Port) $($r.NameTarget)" }
    default { return (($r | Format-List | Out-String).Trim()) }
  }
}
$params = @{ Name = __NAME__; Type = __TYPE__; DnsOnly = $true; NoHostsFile = $true; ErrorAction = 'Stop' }
__SERVER__
$res = Resolve-DnsName @params
$rows = @($res | Where-Object { $_.Section -eq 'Answer' } | ForEach-Object {
  [pscustomobject]@{ name = $_.Name; type = $_.Type.ToString(); ttl = [int]$_.TTL; data = (Get-Data $_) }
})
Write-Output ('__BLOOP_JSON__' + (ConvertTo-Json -InputObject $rows -Compress -Depth 3))
$res | Format-Table -AutoSize | Out-String -Width 220
"#;

#[tauri::command]
pub async fn dns_cli_query(query: CliQuery) -> AppResult<CliResult> {
    let host = validate_host(&query.name)?;
    let rtype = query.record_type.trim().to_ascii_uppercase();
    if !SUPPORTED_TYPES.contains(&rtype.as_str()) {
        return Err(AppError::Invalid(format!("Unsupported record type {rtype}.")));
    }
    let server = match query.server.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(s) => Some(validate_ip(s)?.to_string()),
        None => None,
    };
    query.env.validate()?;

    let spec = match query.method.as_str() {
        "nslookup" => {
            let mut args = vec![format!("-type={rtype}"), host.clone()];
            if let Some(s) = &server {
                args.push(s.clone());
            }
            ProcessSpec::Program { env: windows_or(query.env.clone()), program: "nslookup".into(), args, cwd: None }
        }
        "dig" => {
            let mut args = vec![];
            if let Some(s) = &server {
                args.push(format!("@{s}"));
            }
            if rtype == "PTR" && host.parse::<std::net::IpAddr>().is_ok() {
                args.push("-x".into());
                args.push(host.clone());
            } else {
                args.push(host.clone());
                args.push(rtype.clone());
            }
            args.push("+nocmd".into());
            ProcessSpec::Program { env: windows_or(query.env.clone()), program: "dig".into(), args, cwd: None }
        }
        "resolve-dnsname" => {
            if query.env.is_wsl() {
                return Err(AppError::Unsupported(
                    "Resolve-DnsName is a Windows PowerShell cmdlet and is not available in WSL.".into(),
                ));
            }
            if rtype == "CAA" {
                return Err(AppError::Unsupported("Resolve-DnsName does not support CAA records. Use the native resolver or dig.".into()));
            }
            let name_arg = if rtype == "PTR" {
                match host.parse::<std::net::IpAddr>() {
                    Ok(ip) => crate::net::dns::reverse_name(ip),
                    Err(_) => host.clone(),
                }
            } else {
                host.clone()
            };
            let script = RESOLVE_DNSNAME_SCRIPT
                .replace("__NAME__", &ps_quote(&name_arg))
                .replace("__TYPE__", &ps_quote(&rtype))
                .replace(
                    "__SERVER__",
                    &server.as_ref().map(|s| format!("$params.Server = {}", ps_quote(s))).unwrap_or_default(),
                );
            ProcessSpec::Program {
                env: ExecEnv::Powershell,
                program: "powershell.exe".into(),
                args: vec![
                    "-NoLogo".into(),
                    "-NoProfile".into(),
                    "-NonInteractive".into(),
                    "-ExecutionPolicy".into(),
                    "Bypass".into(),
                    "-EncodedCommand".into(),
                    ps_encode(&script),
                ],
                cwd: None,
            }
        }
        other => return Err(AppError::Invalid(format!("Unknown query method \"{other}\"."))),
    };

    let display = match query.method.as_str() {
        "resolve-dnsname" => format!(
            "Resolve-DnsName -Name {host} -Type {rtype}{} -DnsOnly -NoHostsFile",
            server.as_ref().map(|s| format!(" -Server {s}")).unwrap_or_default()
        ),
        _ => spec.display(),
    };

    let res = run_capture(&spec, Duration::from_secs(30)).await?;
    let (raw, records, parsed) = match query.method.as_str() {
        "dig" => {
            let recs = parse_dig(&res.stdout);
            (res.stdout.clone(), recs, true)
        }
        "resolve-dnsname" => {
            let mut records = Vec::new();
            let mut text = String::new();
            for line in res.stdout.lines() {
                if let Some(json) = line.strip_prefix("__BLOOP_JSON__") {
                    if let Ok(serde_json::Value::Array(items)) = serde_json::from_str::<serde_json::Value>(json) {
                        for it in items {
                            records.push(DnsRecord {
                                name: it["name"].as_str().unwrap_or_default().to_string(),
                                record_type: it["type"].as_str().unwrap_or_default().to_string(),
                                ttl: it["ttl"].as_u64().unwrap_or(0) as u32,
                                data: it["data"].as_str().unwrap_or_default().to_string(),
                            });
                        }
                    }
                } else {
                    text.push_str(line);
                    text.push('\n');
                }
            }
            (text.trim_matches('\n').to_string(), records, true)
        }
        _ => (res.stdout.clone(), vec![], false),
    };

    let not_found = res.exit_code.is_none() && !res.timed_out && res.stdout.is_empty();
    let error = if res.timed_out {
        Some("The command timed out.".to_string())
    } else if res.exit_code != Some(0) && records.is_empty() {
        let msg = res.stderr.trim();
        if msg.contains("command not found") || msg.contains("execvpe") || msg.contains("No such file") || not_found {
            Some(format!("{} is not installed in {}.", query.method, query.env.label()))
        } else if msg.is_empty() {
            Some(format!("{} exited with code {:?}.", query.method, res.exit_code))
        } else {
            Some(msg.lines().take(6).collect::<Vec<_>>().join("\n"))
        }
    } else {
        None
    };

    Ok(CliResult {
        method: query.method,
        environment: res.env_label,
        command: display,
        raw,
        stderr: res.stderr,
        exit_code: res.exit_code,
        duration_ms: res.duration_ms as f64,
        parsed,
        records,
        error,
    })
}

/// nslookup/dig on Windows run directly (not through a shell); cmd vs PowerShell is irrelevant.
fn windows_or(env: ExecEnv) -> ExecEnv {
    match env {
        ExecEnv::Cmd => ExecEnv::Powershell,
        e => e,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_dig_answer() {
        let out = "; <<>> DiG 9.18 <<>> example.com\n;; ANSWER SECTION:\nexample.com.\t\t300\tIN\tA\t93.184.216.34\nexample.com.\t300\tIN\tTXT\t\"v=spf1 -all\"\n\n;; Query time: 12 msec\n";
        let r = parse_dig(out);
        assert_eq!(r.len(), 2);
        assert_eq!(r[0].ttl, 300);
        assert_eq!(r[0].data, "93.184.216.34");
        assert_eq!(r[1].data, "\"v=spf1 -all\"");
    }
}
