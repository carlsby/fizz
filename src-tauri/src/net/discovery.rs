//! Device identification for the network scan.
//!
//! * mDNS / DNS-SD (Bonjour): phones, Macs, Chromecasts, printers and speakers announce real names and models.
//! * SSDP / UPnP: TVs, routers, consoles and Sonos answer with a description XML (friendly name, maker, model).
//! * MAC vendors from the IEEE registry (Wireshark's `manuf` list), downloaded once and cached in the data folder.

use hickory_proto::op::{Message, MessageType, OpCode, Query};
use hickory_proto::rr::{Name, RData, Record, RecordType};
use parking_lot::Mutex;
use regex::Regex;
use socket2::{Domain, Protocol, Socket, Type};
use std::collections::{BTreeSet, HashMap};
use std::net::{Ipv4Addr, SocketAddr};
use std::path::Path;
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant, SystemTime};
use tokio::net::UdpSocket;

/// What a device said about itself. Lower `name_rank` = more trustworthy name.
#[derive(Debug, Default, Clone)]
pub struct Found {
    pub name: Option<String>,
    pub name_rank: u8,
    pub model: Option<String>,
    pub manufacturer: Option<String>,
    pub device_type: Option<String>,
    pub services: BTreeSet<String>,
}

impl Found {
    fn offer_name(&mut self, name: &str, rank: u8) {
        let clean = clean_name(name);
        if clean.is_empty() {
            return;
        }
        if self.name.is_none() || rank < self.name_rank {
            self.name = Some(clean);
            self.name_rank = rank;
        }
    }
    fn offer_model(&mut self, model: &str) {
        let m = model.trim();
        if self.model.is_none() && !m.is_empty() && m.len() < 80 {
            self.model = Some(m.to_string());
        }
    }
    pub fn merge(&mut self, other: Found) {
        if let Some(n) = &other.name {
            self.offer_name(n, other.name_rank);
        }
        if let Some(m) = &other.model {
            self.offer_model(m);
        }
        self.manufacturer = self.manufacturer.take().or(other.manufacturer);
        self.device_type = self.device_type.take().or(other.device_type);
        self.services.extend(other.services);
    }
}

/// "CARLSBY [04:42:1a:2b:c5:ee]" → "CARLSBY", "Carls-iPhone.local." → "Carls-iPhone".
fn clean_name(s: &str) -> String {
    static MAC_SUFFIX: OnceLock<Regex> = OnceLock::new();
    let re = MAC_SUFFIX.get_or_init(|| Regex::new(r"\s*\[[0-9a-fA-F:]{11,}\]$").unwrap());
    let s = s.trim().trim_end_matches('.');
    let s = s.strip_suffix(".local").unwrap_or(s);
    re.replace(s, "").trim().to_string()
}

fn multicast_socket(own: Ipv4Addr, ttl: u32) -> std::io::Result<UdpSocket> {
    let s = Socket::new(Domain::IPV4, Type::DGRAM, Some(Protocol::UDP))?;
    s.set_reuse_address(true)?;
    s.bind(&SocketAddr::from((own, 0)).into())?;
    s.set_multicast_if_v4(&own)?;
    s.set_multicast_ttl_v4(ttl)?;
    s.set_nonblocking(true)?;
    UdpSocket::from_std(s.into())
}

/// Receives datagrams until the deadline, ignoring transient errors (Windows reports ICMP port-unreachable as recv errors).
async fn receive_until(sock: &UdpSocket, deadline: Instant, mut on: impl FnMut(&[u8], Ipv4Addr)) {
    let mut buf = vec![0u8; 9000];
    loop {
        let left = deadline.saturating_duration_since(Instant::now());
        if left.is_zero() {
            break;
        }
        match tokio::time::timeout(left, sock.recv_from(&mut buf)).await {
            Ok(Ok((n, SocketAddr::V4(from)))) => on(&buf[..n], *from.ip()),
            Ok(_) => tokio::time::sleep(Duration::from_millis(5)).await,
            Err(_) => break,
        }
    }
}

// ------------------------------------------------------------------- mDNS

/// Service types worth asking for directly, in addition to whatever devices list under `_services._dns-sd._udp`.
const MDNS_TYPES: &[&str] = &[
    "_companion-link._tcp", "_airplay._tcp", "_raop._tcp", "_googlecast._tcp", "_device-info._tcp", "_ipp._tcp",
    "_ipps._tcp", "_printer._tcp", "_pdl-datastream._tcp", "_hap._tcp", "_spotify-connect._tcp", "_sonos._tcp",
    "_smb._tcp", "_workstation._tcp", "_androidtvremote2._tcp", "_amzn-wplay._tcp", "_rdlink._tcp", "_sleep-proxy._udp",
];

/// Services whose instance name is the user-visible device name ("Carl's iPhone", "Living Room TV").
const NAMING_SERVICES: &[&str] = &[
    "_companion-link", "_airplay", "_googlecast", "_raop", "_spotify-connect", "_sonos", "_hap", "_ipp", "_ipps",
    "_printer", "_device-info", "_smb", "_workstation", "_androidtvremote2", "_amzn-wplay",
];

fn mdns_query(types: &[String]) -> Option<Vec<u8>> {
    let mut m = Message::new();
    m.set_id(0).set_message_type(MessageType::Query).set_op_code(OpCode::Query).set_recursion_desired(false);
    for t in types {
        let name = Name::from_ascii(format!("{t}.local.")).ok()?;
        m.add_query(Query::query(name, RecordType::PTR));
    }
    m.to_vec().ok()
}

fn label(name: &Name, i: usize) -> Option<String> {
    name.iter().nth(i).map(|l| String::from_utf8_lossy(l).into_owned())
}

/// "_googlecast._tcp.local." → "_googlecast"
fn service_of(name: &Name) -> Option<String> {
    let first = label(name, 0)?;
    first.starts_with('_').then_some(first)
}

fn txt_pairs(r: &Record) -> Vec<(String, String)> {
    match r.data() {
        Some(RData::TXT(txt)) => txt
            .txt_data()
            .iter()
            .filter_map(|b| {
                let s = String::from_utf8_lossy(b);
                let (k, v) = s.split_once('=')?;
                Some((k.to_ascii_lowercase(), v.to_string()))
            })
            .collect(),
        _ => vec![],
    }
}

fn handle_mdns(packet: &[u8], from: Ipv4Addr, found: &mut HashMap<Ipv4Addr, Found>, types: &mut BTreeSet<String>) {
    let Ok(msg) = Message::from_vec(packet) else { return };
    if msg.message_type() != MessageType::Response {
        return;
    }
    let f = found.entry(from).or_default();
    for r in msg.answers().iter().chain(msg.additionals()) {
        let owner = r.name();
        match r.data() {
            Some(RData::PTR(ptr)) => {
                let target = &ptr.0;
                if owner.to_ascii().starts_with("_services._dns-sd._udp") {
                    // A list of service types this device offers.
                    if let (Some(a), Some(b)) = (label(target, 0), label(target, 1)) {
                        types.insert(format!("{a}.{b}"));
                        f.services.insert(a);
                    }
                } else if let Some(svc) = service_of(owner) {
                    if svc.starts_with("_sub") {
                        continue;
                    }
                    f.services.insert(svc.clone());
                    if let Some(instance) = label(target, 0) {
                        let rank = if NAMING_SERVICES.contains(&svc.as_str()) { 2 } else { 4 };
                        // RAOP instances look like "A1B2C3D4E5F6@Living Room".
                        let instance = instance.split_once('@').map(|(_, n)| n.to_string()).unwrap_or(instance);
                        f.offer_name(&instance, rank);
                    }
                }
            }
            Some(RData::TXT(_)) => {
                for (k, v) in txt_pairs(r) {
                    match k.as_str() {
                        "fn" | "n" if !v.is_empty() => f.offer_name(&v, 1),
                        "md" | "model" | "am" | "ty" | "rpmd" => f.offer_model(&v),
                        "product" => f.offer_model(v.trim_matches(|c| c == '(' || c == ')')),
                        "usb_mfg" | "manufacturer" | "mfg" if f.manufacturer.is_none() && !v.is_empty() => f.manufacturer = Some(v),
                        _ => {}
                    }
                }
            }
            Some(RData::A(a)) if a.0 == from => f.offer_name(&owner.to_ascii(), 3),
            Some(RData::SRV(srv)) => f.offer_name(&srv.target().to_ascii(), 3),
            _ => {}
        }
    }
}

pub async fn mdns(own: Ipv4Addr, listen: Duration) -> HashMap<Ipv4Addr, Found> {
    let mut found = HashMap::new();
    let Ok(sock) = multicast_socket(own, 255) else { return found };
    let group = SocketAddr::from((Ipv4Addr::new(224, 0, 0, 251), 5353));
    let mut types: BTreeSet<String> = MDNS_TYPES.iter().map(|s| s.to_string()).collect();
    let mut first: Vec<String> = vec!["_services._dns-sd._udp".into()];
    first.extend(types.iter().cloned());
    // A source port other than 5353 makes this a "legacy unicast" query: devices answer us directly.
    if let Some(q) = mdns_query(&first) {
        let _ = sock.send_to(&q, group).await;
    }
    let start = Instant::now();
    let round_two = start + listen / 3;
    let mut asked_again = false;
    let end = start + listen;
    loop {
        let until = if asked_again { end } else { round_two };
        let before = types.len();
        receive_until(&sock, until, |p, from| handle_mdns(p, from, &mut found, &mut types)).await;
        if asked_again {
            break;
        }
        asked_again = true;
        // Ask again: once for packets that got lost, and for service types devices listed that we did not know.
        let mut again: Vec<String> = types.iter().cloned().collect();
        if types.len() == before {
            again.truncate(MDNS_TYPES.len());
        }
        if let Some(q) = mdns_query(&again) {
            let _ = sock.send_to(&q, group).await;
        }
    }
    found
}

// ------------------------------------------------------------------- SSDP

pub async fn ssdp(own: Ipv4Addr, listen: Duration) -> HashMap<Ipv4Addr, Found> {
    let mut locations: HashMap<Ipv4Addr, Vec<String>> = HashMap::new();
    if let Ok(sock) = multicast_socket(own, 2) {
        let group = SocketAddr::from((Ipv4Addr::new(239, 255, 255, 250), 1900));
        let search = "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: ssdp:all\r\n\r\n";
        let _ = sock.send_to(search.as_bytes(), group).await;
        let deadline = Instant::now() + listen;
        let mut resent = false;
        while Instant::now() < deadline {
            let step = (Instant::now() + Duration::from_millis(500)).min(deadline);
            receive_until(&sock, step, |p, from| {
                let text = String::from_utf8_lossy(p);
                for line in text.lines() {
                    if let Some((k, v)) = line.split_once(':') {
                        if k.trim().eq_ignore_ascii_case("location") {
                            let list = locations.entry(from).or_default();
                            let v = v.trim().to_string();
                            if !list.contains(&v) && list.len() < 4 {
                                list.push(v);
                            }
                        }
                    }
                }
            })
            .await;
            if !resent {
                resent = true;
                let _ = sock.send_to(search.as_bytes(), group).await;
            }
        }
    }

    let client = match reqwest::Client::builder()
        .timeout(Duration::from_millis(2500))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent(concat!("Bloop/", env!("CARGO_PKG_VERSION")))
        .build()
    {
        Ok(c) => c,
        Err(_) => return HashMap::new(),
    };
    let mut tasks = tokio::task::JoinSet::new();
    for (ip, urls) in locations {
        let client = client.clone();
        tasks.spawn(async move {
            let mut f = Found::default();
            for url in urls {
                // Only fetch descriptions served by the device that answered (no requests to other hosts).
                let same_host = reqwest::Url::parse(&url).ok().and_then(|u| u.host_str().map(|h| h == ip.to_string())).unwrap_or(false);
                if !same_host {
                    continue;
                }
                if let Ok(resp) = client.get(&url).send().await {
                    if let Ok(xml) = resp.text().await {
                        f.merge(parse_upnp(&xml));
                    }
                }
                if f.name.is_some() && f.model.is_some() {
                    break;
                }
            }
            (ip, f)
        });
    }
    let mut out = HashMap::new();
    while let Some(Ok((ip, f))) = tasks.join_next().await {
        out.insert(ip, f);
    }
    out
}

fn xml_unescape(s: &str) -> String {
    s.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'")
}

/// Reads the root device's fields from a UPnP description document.
pub fn parse_upnp(xml: &str) -> Found {
    let tag = |t: &str| -> Option<String> {
        let re = Regex::new(&format!(r"(?is)<{t}>\s*(.*?)\s*</{t}>")).ok()?;
        re.captures(xml).map(|c| xml_unescape(&c[1])).filter(|v| !v.is_empty())
    };
    let mut f = Found::default();
    let device_type = tag("deviceType").unwrap_or_default();
    // Wi-Fi Protected Setup descriptions are a router sub-service ("WPS Access Point"), not the device itself.
    if device_type.contains("WFADevice") {
        return f;
    }
    if let Some(n) = tag("friendlyName") {
        f.offer_name(&n, 2);
    }
    if let Some(m) = tag("modelName") {
        f.offer_model(&m);
    }
    f.manufacturer = tag("manufacturer");
    f.device_type = (!device_type.is_empty()).then(|| device_type.split(':').nth(3).unwrap_or(&device_type).to_string());
    f.services.insert("upnp".into());
    f
}

// ---------------------------------------------------------------- vendors

type VendorMap = HashMap<[u8; 3], String>;
static VENDORS: Mutex<Option<Arc<VendorMap>>> = Mutex::new(None);
const MANUF_URL: &str = "https://www.wireshark.org/download/automated/data/manuf";
const MANUF_MAX_AGE: Duration = Duration::from_secs(60 * 60 * 24 * 60);

/// "Samsung Electronics Co.,Ltd" → "Samsung", "TP-LINK TECHNOLOGIES CO.,LTD." → "TP-LINK".
pub fn clean_vendor(s: &str) -> String {
    const SUFFIXES: &[&str] = &[
        "co.,ltd", "co., ltd", "co ltd", "co.ltd", "corporation", "corp", "incorporated", "inc", "limited", "ltd", "llc",
        "gmbh", "ab", "s.a", "sa", "b.v", "bv", "ag", "oy", "a/s", "asa", "s.p.a", "pte", "pty", "plc", "kg", "co",
        "technologies", "technology", "electronics", "communications", "international", "holdings", "group", "systems",
    ];
    let mut v = s.trim().to_string();
    loop {
        let before = v.clone();
        v = v.trim_end_matches(|c: char| c == '.' || c == ',' || c.is_whitespace()).to_string();
        let lower = v.to_ascii_lowercase();
        for suf in SUFFIXES {
            if lower.ends_with(suf) && lower.len() > suf.len() {
                let cut = v.len() - suf.len();
                let prev = v[..cut].chars().last();
                if matches!(prev, Some(' ') | Some(',')) {
                    v.truncate(cut);
                    break;
                }
            }
        }
        if v == before {
            break;
        }
    }
    if v.is_empty() { s.trim().to_string() } else { v }
}

fn parse_manuf(text: &str) -> VendorMap {
    let mut map = HashMap::new();
    for line in text.lines() {
        if line.starts_with('#') || line.trim().is_empty() {
            continue;
        }
        let mut cols = line.split('\t');
        let (Some(prefix), Some(short)) = (cols.next(), cols.next()) else { continue };
        let (prefix, short) = (prefix.trim(), short.trim());
        if prefix.contains('/') {
            continue; // MA-M / MA-S blocks are shared by many vendors.
        }
        let bytes: Vec<u8> = prefix.split([':', '-']).filter_map(|h| u8::from_str_radix(h, 16).ok()).collect();
        if bytes.len() != 3 {
            continue;
        }
        let long = cols.next().map(str::trim).filter(|l| !l.is_empty()).unwrap_or(short);
        map.insert([bytes[0], bytes[1], bytes[2]], clean_vendor(long));
    }
    map
}

/// Vendor table, from memory, the cached file, or a fresh download (refreshed every 60 days).
pub async fn vendors(data_dir: Option<&Path>) -> Arc<VendorMap> {
    if let Some(v) = VENDORS.lock().clone() {
        return v;
    }
    let Some(dir) = data_dir else { return Arc::new(HashMap::new()) };
    let path = dir.join("manuf.txt");
    let fresh = std::fs::metadata(&path)
        .and_then(|m| m.modified())
        .map(|t| SystemTime::now().duration_since(t).unwrap_or_default() < MANUF_MAX_AGE)
        .unwrap_or(false);
    if !fresh {
        let download = async {
            let client = reqwest::Client::builder().timeout(Duration::from_secs(20)).user_agent(concat!("Bloop/", env!("CARGO_PKG_VERSION"))).build().ok()?;
            let resp = client.get(MANUF_URL).send().await.ok()?.error_for_status().ok()?;
            resp.text().await.ok()
        };
        if let Some(text) = download.await.filter(|t| t.len() > 100_000) {
            let _ = std::fs::create_dir_all(dir);
            let _ = std::fs::write(&path, &text);
        }
    }
    let map = Arc::new(std::fs::read_to_string(&path).map(|t| parse_manuf(&t)).unwrap_or_default());
    if !map.is_empty() {
        *VENDORS.lock() = Some(map.clone());
    }
    map
}

// ---------------------------------------------------------------- classify

/// Best guess at what kind of device this is, for the icon.
pub fn classify(is_gateway: bool, is_self: bool, randomized_mac: bool, texts: &[&str], services: &BTreeSet<String>) -> &'static str {
    if is_gateway {
        return "router";
    }
    if is_self {
        return "computer";
    }
    let hay = texts.iter().map(|t| t.to_ascii_lowercase()).collect::<Vec<_>>().join(" ");
    let has = |words: &[&str]| words.iter().any(|w| hay.contains(w));
    let svc = |names: &[&str]| names.iter().any(|n| services.contains(*n));

    if svc(&["_ipp", "_ipps", "_printer", "_pdl-datastream"]) || has(&["printer", "laserjet", "officejet", "deskjet", "pixma", "ecotank"]) {
        return "printer";
    }
    if has(&["playstation", "xbox", "nintendo", "sony interactive"]) {
        return "console";
    }
    if has(&["macbook", "imac", "mac mini", "macmini", "mac pro", "macpro", "desktop-", "laptop-", "windows", "thinkpad"])
        || svc(&["_workstation", "_rdlink", "_smb"])
    {
        return "computer";
    }
    if svc(&["_googlecast", "_androidtvremote2", "_amzn-wplay"])
        || has(&["chromecast", "appletv", "apple tv", "television", "bravia", "webos", "tizen", "roku", "smart tv", "android tv", "fire tv", "shield"])
    {
        return "tv";
    }
    if svc(&["_sonos", "_spotify-connect"]) || has(&["sonos", "speaker", "homepod", "audioaccessory", "soundbar", "echo", "bose"]) {
        return "speaker";
    }
    if has(&["iphone", "ipad", "android", "galaxy", "pixel", "oneplus", "xiaomi phone"]) || svc(&["_companion-link"]) {
        return "phone";
    }
    if has(&["internetgatewaydevice", "wlanaccesspoint", "access point", "router", "mesh", "extender", "ubiquiti", "unifi"]) {
        return "router";
    }
    if svc(&["_hap"]) || has(&["espressif", "tuya", "shelly", "develco", "signify", "philips lighting", "hue", "ikea", "nest", "ring", "tado", "netatmo", "sensibo"]) {
        return "iot";
    }
    if randomized_mac {
        return "phone";
    }
    "unknown"
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vendor_names_are_cleaned() {
        assert_eq!(clean_vendor("Samsung Electronics Co.,Ltd"), "Samsung");
        assert_eq!(clean_vendor("TP-LINK TECHNOLOGIES CO.,LTD."), "TP-LINK");
        assert_eq!(clean_vendor("Apple, Inc."), "Apple");
        assert_eq!(clean_vendor("ASUSTek COMPUTER INC."), "ASUSTek COMPUTER");
        assert_eq!(clean_vendor("Sonos, Inc."), "Sonos");
        assert_eq!(clean_vendor("Inc"), "Inc");
    }

    #[test]
    fn manuf_lines() {
        let m = parse_manuf("# comment\n00:00:0C         \tCisco       \tCisco Systems, Inc\nE8:9C:25\tASUSTekCOMPU\tASUSTek COMPUTER INC.\n00:1B:C5:00:00:00/36\tConverge\tConverging Systems\n");
        assert_eq!(m.get(&[0, 0, 0x0c]).map(String::as_str), Some("Cisco"));
        assert_eq!(m.get(&[0xe8, 0x9c, 0x25]).map(String::as_str), Some("ASUSTek COMPUTER"));
        assert_eq!(m.len(), 2);
    }

    #[test]
    fn upnp_description() {
        let f = parse_upnp("<root><device><deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType><friendlyName>Living Room &amp; Kitchen</friendlyName><manufacturer>Sonos, Inc.</manufacturer><modelName>Sonos One</modelName><deviceList><device><friendlyName>inner</friendlyName></device></deviceList></device></root>");
        assert_eq!(f.name.as_deref(), Some("Living Room & Kitchen"));
        assert_eq!(f.model.as_deref(), Some("Sonos One"));
        assert_eq!(f.device_type.as_deref(), Some("MediaRenderer"));
    }

    #[test]
    fn names_and_kinds() {
        assert_eq!(clean_name("CARLSBY [04:42:1a:2b:c5:ee]"), "CARLSBY");
        assert_eq!(clean_name("Carls-iPhone.local."), "Carls-iPhone");
        let none = BTreeSet::new();
        let cast: BTreeSet<String> = ["_googlecast".to_string()].into();
        assert_eq!(classify(false, false, false, &["Living Room"], &cast), "tv");
        assert_eq!(classify(false, false, false, &["HP LaserJet Pro"], &none), "printer");
        assert_eq!(classify(false, false, true, &[], &none), "phone");
        assert_eq!(classify(true, false, false, &[], &none), "router");
        assert_eq!(classify(false, false, false, &["Espressif"], &none), "iot");
    }

    /// Listens on the real network.
    #[tokio::test]
    #[ignore]
    async fn discover_local_devices() {
        let own = match netdev::get_default_interface().ok().and_then(|i| i.ipv4.first().map(|n| n.addr())) {
            Some(ip) => ip,
            None => return,
        };
        let (m, s) = tokio::join!(mdns(own, Duration::from_millis(2500)), ssdp(own, Duration::from_millis(2500)));
        for (ip, f) in m.iter() {
            println!("mDNS {ip:15} name={:?} model={:?} services={:?}", f.name, f.model, f.services);
        }
        for (ip, f) in s.iter() {
            println!("SSDP {ip:15} name={:?} maker={:?} model={:?} type={:?}", f.name, f.manufacturer, f.model, f.device_type);
        }
        let v = vendors(Some(&std::env::temp_dir().join("bloop-test"))).await;
        println!("vendors loaded: {}", v.len());
    }
}
