//! Local network discovery: lists the devices that share this computer's network.
//!
//! 1. Every address in the local IPv4 subnet gets an ICMP echo (IcmpSendEcho, no admin rights needed).
//! 2. The system neighbour (ARP) table is read afterwards. Windows resolves a MAC address before it
//!    sends each echo, so devices that ignore ping still show up there.
//! 3. Names come from Windows' own resolver (DNS, LLMNR, NetBIOS and mDNS), like Explorer's Network view.

use crate::error::{AppError, AppResult};
use ipnet::Ipv4Net;
use serde::Serialize;
use std::collections::BTreeMap;
use std::net::{IpAddr, Ipv4Addr};
use std::sync::Arc;
use std::time::{Duration, Instant};

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LanDevice {
    pub ip: String,
    pub mac: Option<String>,
    pub hostname: Option<String>,
    pub latency_ms: Option<u32>,
    pub is_self: bool,
    pub is_gateway: bool,
    /// Locally administered MAC — phones and laptops use these for privacy, so the address changes per network.
    pub randomized_mac: bool,
    pub replied_to_ping: bool,
    /// Name the device announced itself (mDNS / UPnP), e.g. "Living Room TV".
    pub name: Option<String>,
    pub model: Option<String>,
    pub manufacturer: Option<String>,
    /// Maker of the network card, from the MAC address (IEEE registry).
    pub vendor: Option<String>,
    /// router, computer, phone, tv, speaker, printer, console, iot or unknown.
    pub kind: String,
    pub services: Vec<String>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LanScan {
    pub interface: String,
    pub address: String,
    pub network: String,
    pub gateway: Option<String>,
    pub scanned: u32,
    /// The subnet was larger than /22, so only the /24 around this computer was scanned.
    pub truncated: bool,
    pub duration_ms: f64,
    pub devices: Vec<LanDevice>,
}

const PING_TIMEOUT_MS: u32 = 800;
const CONCURRENCY: usize = 128;
const NAME_TIMEOUT: Duration = Duration::from_millis(2500);

fn fmt_mac(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02X}")).collect::<Vec<_>>().join(":")
}

#[cfg(windows)]
fn icmp_ping(ip: Ipv4Addr, timeout_ms: u32) -> Option<u32> {
    use windows_sys::Win32::Foundation::INVALID_HANDLE_VALUE;
    use windows_sys::Win32::NetworkManagement::IpHelper::{IcmpCloseHandle, IcmpCreateFile, IcmpSendEcho, ICMP_ECHO_REPLY};
    let payload = *b"bloop-lan-scan..";
    // u64 storage keeps the reply struct (which contains a pointer) properly aligned.
    let mut reply = vec![0u64; (std::mem::size_of::<ICMP_ECHO_REPLY>() + payload.len() + 8 + 64) / 8 + 1];
    unsafe {
        let handle = IcmpCreateFile();
        if handle == INVALID_HANDLE_VALUE {
            return None;
        }
        let n = IcmpSendEcho(
            handle,
            u32::from_ne_bytes(ip.octets()),
            payload.as_ptr().cast(),
            payload.len() as u16,
            std::ptr::null(),
            reply.as_mut_ptr().cast(),
            (reply.len() * 8) as u32,
            timeout_ms,
        );
        let r = &*(reply.as_ptr() as *const ICMP_ECHO_REPLY);
        let ok = n > 0 && r.Status == 0 && r.Address == u32::from_ne_bytes(ip.octets());
        let rtt = r.RoundTripTime;
        IcmpCloseHandle(handle);
        ok.then_some(rtt)
    }
}

#[cfg(not(windows))]
fn icmp_ping(_ip: Ipv4Addr, _timeout_ms: u32) -> Option<u32> {
    None
}

/// Neighbour-table entries (IP → MAC) on the given interface that are currently resolved.
#[cfg(windows)]
fn neighbours(if_index: u32) -> Vec<(Ipv4Addr, [u8; 6])> {
    use windows_sys::Win32::NetworkManagement::IpHelper::{FreeMibTable, GetIpNetTable2, MIB_IPNET_TABLE2};
    use windows_sys::Win32::Networking::WinSock::AF_INET;
    let mut out = Vec::new();
    unsafe {
        let mut table: *mut MIB_IPNET_TABLE2 = std::ptr::null_mut();
        if GetIpNetTable2(AF_INET, &mut table) != 0 || table.is_null() {
            return out;
        }
        let rows = std::slice::from_raw_parts((*table).Table.as_ptr(), (*table).NumEntries as usize);
        for r in rows {
            // NL_NEIGHBOR_STATE: 0 unreachable, 1 incomplete, 2 probe, 3 delay, 4 stale, 5 reachable, 6 permanent.
            if r.InterfaceIndex != if_index || r.State < 2 || r.PhysicalAddressLength != 6 {
                continue;
            }
            let mut mac = [0u8; 6];
            mac.copy_from_slice(&r.PhysicalAddress[..6]);
            // Skip empty, broadcast and multicast addresses.
            if mac.iter().all(|b| *b == 0) || mac[0] & 1 == 1 {
                continue;
            }
            let ip = Ipv4Addr::from(r.Address.Ipv4.sin_addr.S_un.S_addr.to_ne_bytes());
            out.push((ip, mac));
        }
        FreeMibTable(table.cast());
    }
    out
}

#[cfg(not(windows))]
fn neighbours(_if_index: u32) -> Vec<(Ipv4Addr, [u8; 6])> {
    Vec::new()
}

/// Reverse name through the OS resolver; `None` when it only echoes the address back.
async fn host_name(ip: Ipv4Addr) -> Option<String> {
    let lookup = tokio::task::spawn_blocking(move || dns_lookup::lookup_addr(&IpAddr::V4(ip)).ok());
    let name = tokio::time::timeout(NAME_TIMEOUT, lookup).await.ok()?.ok()??;
    let name = name.trim_end_matches('.').to_string();
    (!name.is_empty() && name.parse::<IpAddr>().is_err()).then_some(name)
}

#[tauri::command]
pub async fn lan_scan(app: tauri::AppHandle) -> AppResult<LanScan> {
    use tauri::Manager;
    scan(app.path().app_data_dir().ok()).await
}

pub async fn scan(data_dir: Option<std::path::PathBuf>) -> AppResult<LanScan> {
    let started = Instant::now();
    let iface = netdev::get_default_interface()
        .map_err(|e| AppError::Network(format!("No active network connection was found ({e}).")))?;
    let own = iface
        .ipv4
        .first()
        .ok_or_else(|| AppError::Network("The active network adapter has no IPv4 address.".into()))?;
    let own_ip: Ipv4Addr = own.addr();
    let prefix = own.prefix_len();
    let full = Ipv4Net::new(own_ip, prefix).map_err(|e| AppError::Other(e.to_string()))?.trunc();
    let truncated = prefix < 22;
    let net = if truncated { Ipv4Net::new(own_ip, 24).expect("valid prefix").trunc() } else { full };
    let gateway: Option<Ipv4Addr> = iface.gateway.as_ref().and_then(|g| g.ipv4.first().copied());
    let hosts: Vec<Ipv4Addr> = net.hosts().filter(|h| *h != own_ip).collect();

    // 1. Ping sweep, while mDNS, SSDP and the vendor table load in parallel.
    let listen = Duration::from_millis(2600);
    let discovery = async {
        tokio::join!(
            super::discovery::mdns(own_ip, listen),
            super::discovery::ssdp(own_ip, listen),
            super::discovery::vendors(data_dir.as_deref()),
        )
    };
    let sweep = async {
        let limit = Arc::new(tokio::sync::Semaphore::new(CONCURRENCY));
        let mut pings = tokio::task::JoinSet::new();
        for ip in hosts.iter().copied() {
            let limit = limit.clone();
            pings.spawn(async move {
                let _permit = limit.acquire_owned().await.ok()?;
                let rtt = tokio::task::spawn_blocking(move || icmp_ping(ip, PING_TIMEOUT_MS)).await.ok()??;
                Some((ip, rtt))
            });
        }
        let mut replies = Vec::new();
        while let Some(res) = pings.join_next().await {
            if let Ok(Some(hit)) = res {
                replies.push(hit);
            }
        }
        replies
    };
    let (replies, (mdns, ssdp, vendors)) = tokio::join!(sweep, discovery);

    let mut found: BTreeMap<Ipv4Addr, LanDevice> = BTreeMap::new();
    let blank = |ip: Ipv4Addr| LanDevice {
        ip: ip.to_string(),
        mac: None,
        hostname: None,
        latency_ms: None,
        is_self: false,
        is_gateway: Some(ip) == gateway,
        randomized_mac: false,
        replied_to_ping: false,
        name: None,
        model: None,
        manufacturer: None,
        vendor: None,
        kind: String::new(),
        services: vec![],
    };
    for (ip, rtt) in replies {
        let d = found.entry(ip).or_insert_with(|| blank(ip));
        d.latency_ms = Some(rtt);
        d.replied_to_ping = true;
    }

    // 2. Neighbour table (also catches devices that drop ICMP).
    let idx = iface.index;
    let table = tokio::task::spawn_blocking(move || neighbours(idx)).await.unwrap_or_default();
    for (ip, mac) in table {
        if !net.contains(&ip) || ip == net.network() || ip == net.broadcast() || ip == own_ip {
            continue;
        }
        let d = found.entry(ip).or_insert_with(|| blank(ip));
        d.mac = Some(fmt_mac(&mac));
        d.randomized_mac = mac[0] & 0x02 != 0;
        if !d.randomized_mac {
            d.vendor = vendors.get(&[mac[0], mac[1], mac[2]]).cloned();
        }
    }

    // This computer.
    let own_mac = iface.mac_addr.map(|m| m.octets());
    found.insert(
        own_ip,
        LanDevice {
            ip: own_ip.to_string(),
            mac: own_mac.map(|m| fmt_mac(&m)),
            hostname: std::env::var("COMPUTERNAME").ok(),
            latency_ms: Some(0),
            is_self: true,
            is_gateway: false,
            randomized_mac: own_mac.is_some_and(|m| m[0] & 0x02 != 0),
            replied_to_ping: true,
            name: None,
            model: None,
            manufacturer: None,
            vendor: own_mac.and_then(|m| vendors.get(&[m[0], m[1], m[2]]).cloned()),
            kind: String::new(),
            services: vec![],
        },
    );

    // 3. What devices said about themselves (mDNS and UPnP). Devices that only answered here are added too.
    let mut said: std::collections::HashMap<Ipv4Addr, super::discovery::Found> = std::collections::HashMap::new();
    for (ip, f) in mdns.into_iter().chain(ssdp) {
        said.entry(ip).or_default().merge(f);
    }
    for (ip, f) in said {
        if !net.contains(&ip) || ip == own_ip {
            continue;
        }
        let d = found.entry(ip).or_insert_with(|| blank(ip));
        d.name = f.name;
        d.model = f.model;
        d.manufacturer = f.manufacturer.map(|m| super::discovery::clean_vendor(&m));
        d.services = f.services.iter().cloned().collect();
        if let Some(t) = f.device_type {
            d.services.push(t);
        }
    }

    // 4. DNS / NetBIOS names, in parallel.
    let mut names = tokio::task::JoinSet::new();
    for ip in found.iter().filter(|(_, d)| !d.is_self).map(|(ip, _)| *ip) {
        names.spawn(async move { (ip, host_name(ip).await) });
    }
    while let Some(Ok((ip, name))) = names.join_next().await {
        if let (Some(d), Some(n)) = (found.get_mut(&ip), name) {
            d.hostname = Some(n);
        }
    }

    for d in found.values_mut() {
        let texts = [d.name.as_deref(), d.hostname.as_deref(), d.model.as_deref(), d.manufacturer.as_deref(), d.vendor.as_deref()];
        let texts: Vec<&str> = texts.into_iter().flatten().chain(d.services.iter().map(String::as_str)).collect();
        let services: std::collections::BTreeSet<String> = d.services.iter().cloned().collect();
        d.kind = super::discovery::classify(d.is_gateway, d.is_self, d.randomized_mac, &texts, &services).into();
    }

    Ok(LanScan {
        interface: iface.friendly_name.clone().unwrap_or_else(|| iface.name.clone()),
        address: format!("{own_ip}/{prefix}"),
        network: net.to_string(),
        gateway: gateway.map(|g| g.to_string()),
        scanned: hosts.len() as u32,
        truncated,
        duration_ms: started.elapsed().as_secs_f64() * 1000.0,
        devices: found.into_values().collect(),
    })
}

#[cfg(test)]
mod tests {
    #[test]
    fn mac_format() {
        assert_eq!(super::fmt_mac(&[0x0a, 0xbc, 0, 1, 2, 0xff]), "0A:BC:00:01:02:FF");
    }

    /// Scans the real local network.
    #[tokio::test]
    #[ignore]
    async fn scan_local_network() {
        let s = super::scan(Some(std::env::temp_dir().join("bloop-test"))).await.unwrap();
        println!("{} {} on {} gw={:?} scanned={} in {:.0} ms", s.interface, s.address, s.network, s.gateway, s.scanned, s.duration_ms);
        for d in &s.devices {
            println!("  {:15} {:17} {:>4} {:9} name={:?} host={:?} model={:?} maker={:?} vendor={:?}", d.ip, d.mac.clone().unwrap_or_default(), d.latency_ms.map(|x| x.to_string()).unwrap_or("-".into()), d.kind, d.name, d.hostname, d.model, d.manufacturer, d.vendor);
        }
        assert!(s.devices.iter().any(|d| d.is_self));
    }
}
