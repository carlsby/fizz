//! Shared helpers: console output decoding, process flags and input validation.

use crate::error::{AppError, AppResult};
use std::net::IpAddr;

/// `CREATE_NO_WINDOW` — keeps spawned console programs from flashing a window.
pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Builds a std Command that never shows a console window.
pub fn std_command(program: &str) -> std::process::Command {
    #[allow(unused_mut)]
    let mut cmd = std::process::Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// Decodes bytes produced by a console program.
///
/// Windows console tools (ping, nslookup, tracert...) write in the OEM code page
/// (e.g. CP850 on Swedish systems); wsl.exe may write UTF-16LE; Linux tools write UTF-8.
pub fn decode_output(bytes: &[u8]) -> String {
    if bytes.is_empty() {
        return String::new();
    }
    if looks_utf16le(bytes) {
        let start = if bytes.starts_with(&[0xFF, 0xFE]) { 2 } else { 0 };
        let units: Vec<u16> = bytes[start..]
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        return String::from_utf16_lossy(&units).replace('\0', "");
    }
    match std::str::from_utf8(bytes) {
        Ok(s) => s.trim_start_matches('\u{feff}').to_string(),
        Err(_) => decode_oem(bytes),
    }
}

fn looks_utf16le(bytes: &[u8]) -> bool {
    if bytes.starts_with(&[0xFF, 0xFE]) {
        return true;
    }
    if bytes.len() < 4 {
        return false;
    }
    let sample = &bytes[..bytes.len().min(256)];
    let odd_zeros = sample.iter().skip(1).step_by(2).filter(|b| **b == 0).count();
    let pairs = sample.len() / 2;
    pairs > 0 && odd_zeros * 10 >= pairs * 7
}

#[cfg(windows)]
fn decode_oem(bytes: &[u8]) -> String {
    use windows_sys::Win32::Globalization::{MultiByteToWideChar, CP_OEMCP};
    unsafe {
        let len = MultiByteToWideChar(CP_OEMCP, 0, bytes.as_ptr(), bytes.len() as i32, std::ptr::null_mut(), 0);
        if len <= 0 {
            return String::from_utf8_lossy(bytes).into_owned();
        }
        let mut buf = vec![0u16; len as usize];
        MultiByteToWideChar(CP_OEMCP, 0, bytes.as_ptr(), bytes.len() as i32, buf.as_mut_ptr(), len);
        String::from_utf16_lossy(&buf)
    }
}

#[cfg(not(windows))]
fn decode_oem(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes).into_owned()
}

/// Incremental UTF-8 decoder for byte streams (PTY output) that may split code points.
#[derive(Default)]
pub struct Utf8Stream {
    pending: Vec<u8>,
}

impl Utf8Stream {
    pub fn push(&mut self, chunk: &[u8]) -> String {
        self.pending.extend_from_slice(chunk);
        let valid_up_to = match std::str::from_utf8(&self.pending) {
            Ok(_) => self.pending.len(),
            Err(e) => match e.error_len() {
                // Incomplete sequence at the end: keep it for the next chunk.
                None => e.valid_up_to(),
                // Truly invalid bytes: decode lossily and move on.
                Some(_) => {
                    let s = String::from_utf8_lossy(&self.pending).into_owned();
                    self.pending.clear();
                    return s;
                }
            },
        };
        let rest = self.pending.split_off(valid_up_to);
        let out = String::from_utf8(std::mem::replace(&mut self.pending, rest)).unwrap_or_default();
        out
    }
}

/// Validates a DNS host name (or IP literal). Rejects anything that could be
/// interpreted as a flag or shell syntax by external tools.
pub fn validate_host(input: &str) -> AppResult<String> {
    let host = input.trim().trim_end_matches('.');
    if host.is_empty() {
        return Err(AppError::Invalid("Enter a host name or IP address.".into()));
    }
    if host.parse::<IpAddr>().is_ok() {
        return Ok(host.to_string());
    }
    if host.len() > 253 {
        return Err(AppError::Invalid("Host name is longer than 253 characters.".into()));
    }
    for label in host.split('.') {
        if label.is_empty() || label.len() > 63 {
            return Err(AppError::Invalid(format!("Invalid host name label in \"{host}\".")));
        }
        if label.starts_with('-') {
            return Err(AppError::Invalid("Host name labels cannot start with '-'.".into()));
        }
        if !label.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '*') {
            return Err(AppError::Invalid(format!(
                "\"{host}\" contains characters that are not allowed in a host name. Internationalized names must be entered in punycode (xn--…)."
            )));
        }
    }
    Ok(host.to_string())
}

pub fn validate_ip(input: &str) -> AppResult<IpAddr> {
    input
        .trim()
        .parse::<IpAddr>()
        .map_err(|_| AppError::Invalid(format!("\"{}\" is not a valid IP address.", input.trim())))
}

/// Quotes a string for safe inclusion inside a PowerShell single-quoted literal.
pub fn ps_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

/// Encodes a PowerShell script for `-EncodedCommand` (base64 of UTF-16LE).
pub fn ps_encode(script: &str) -> String {
    use base64::Engine;
    let bytes: Vec<u8> = script.encode_utf16().flat_map(|u| u.to_le_bytes()).collect();
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

pub fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn host_validation() {
        assert!(validate_host("example.com").is_ok());
        assert!(validate_host("_sip._tcp.example.com").is_ok());
        assert!(validate_host("1.1.1.1").is_ok());
        assert!(validate_host("2606:4700::1111").is_ok());
        assert!(validate_host("-rf").is_err());
        assert!(validate_host("a.com; rm -rf /").is_err());
        assert!(validate_host("a.com' | x").is_err());
        assert!(validate_host("").is_err());
    }

    #[test]
    fn decodes_utf16() {
        let s: Vec<u8> = "Ubuntu\r\n".encode_utf16().flat_map(|u| u.to_le_bytes()).collect();
        assert_eq!(decode_output(&s), "Ubuntu\r\n");
    }

    #[test]
    fn utf8_stream_handles_split() {
        let mut d = Utf8Stream::default();
        let bytes = "åäö".as_bytes();
        let a = d.push(&bytes[..1]);
        let b = d.push(&bytes[1..]);
        assert_eq!(format!("{a}{b}"), "åäö");
    }

    #[test]
    fn ps_quote_escapes() {
        assert_eq!(ps_quote("it's"), "'it''s'");
    }
}
