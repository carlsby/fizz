//! Bloop — native backend. Every module exposes typed Tauri commands.

mod db;
mod env;
mod error;
mod net;
mod process;
mod pty;
mod tools;
mod util;

use std::sync::Arc;
use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(tauri_plugin_window_state::StateFlags::all() & !tauri_plugin_window_state::StateFlags::VISIBLE)
                .build(),
        )
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            let database = db::Db::open(&dir.join("bloop.db"))?;
            app.manage(database);
            app.manage(Arc::new(process::ProcessRegistry::default()));
            app.manage(Arc::new(pty::PtyRegistry::default()));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // persistence
            db::kv_get,
            db::kv_set,
            db::kv_remove,
            db::history_add,
            db::history_list,
            db::history_delete,
            db::history_clear,
            db::history_stats,
            db::snippets_list,
            db::snippets_save,
            db::snippets_delete,
            db::commands_list,
            db::commands_save,
            db::commands_delete,
            db::data_export,
            db::data_import,
            db::data_reset,
            // environments & processes
            env::env_detect,
            process::process_spawn,
            process::process_kill,
            process::process_run,
            pty::pty_spawn,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill,
            // networking
            net::dns::dns_query,
            net::dns_cli::dns_cli_query,
            net::whois::whois_lookup,
            net::public_ip::public_ip_lookup,
            net::lan::lan_scan,
            // tools
            tools::files::file_read_text,
            tools::files::file_write_text,
            tools::system::app_info,
            tools::system::open_data_dir,
            tools::system::open_link,
            tools::system::terminal_font_hint,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Bloop");
}

/// Live checks against the real network and OS. Run with `cargo test -- --ignored`.
#[cfg(test)]
mod live_tests {
    use crate::env::ExecEnv;
    use crate::net::dns::{query, DnsQuery, ResolverSpec};

    fn cf() -> ResolverSpec {
        ResolverSpec { label: "Cloudflare".into(), servers: vec!["1.1.1.1".into()], port: None, protocol: None }
    }

    #[tokio::test]
    #[ignore]
    async fn dns_all_types() {
        for (name, t) in [("cloudflare.com", "A"), ("cloudflare.com", "AAAA"), ("www.github.com", "CNAME"), ("gmail.com", "MX"), ("google.com", "TXT"),
                          ("cloudflare.com", "NS"), ("cloudflare.com", "SOA"), ("1.1.1.1", "PTR"), ("google.com", "CAA"), ("_sip._tls.microsoft.com", "SRV")] {
            let r = query(DnsQuery { name: name.into(), record_type: t.into(), resolver: cf(), timeout_ms: Some(5000) }).await.unwrap();
            println!("{t:5} {name:28} {:>7.1}ms {} {:?}", r.duration_ms, r.status, r.records.iter().map(|x| format!("{} {}", x.ttl, x.data)).take(2).collect::<Vec<_>>());
            assert_eq!(r.status, "NOERROR", "{t} {name}");
            assert!(!r.records.is_empty(), "{t} {name}");
        }
        let sys = query(DnsQuery { name: "example.com".into(), record_type: "A".into(), resolver: ResolverSpec { label: "System".into(), servers: vec![], port: None, protocol: None }, timeout_ms: Some(5000) }).await.unwrap();
        println!("system resolver servers: {:?} -> {:?}", sys.servers, sys.records.iter().map(|r| &r.data).collect::<Vec<_>>());
        let nx = query(DnsQuery { name: "does-not-exist-bloop-test.invalid".into(), record_type: "A".into(), resolver: cf(), timeout_ms: Some(5000) }).await.unwrap();
        println!("nxdomain status: {}", nx.status);
        assert_eq!(nx.status, "NXDOMAIN");
        let dup: std::collections::HashSet<_> = sys.servers.iter().collect();
        assert_eq!(dup.len(), sys.servers.len());
    }

    #[tokio::test]
    #[ignore]
    async fn dns_cli_methods() {
        for method in ["nslookup", "resolve-dnsname"] {
            let r = crate::net::dns_cli::dns_cli_query(crate::net::dns_cli::CliQuery {
                method: method.into(), env: ExecEnv::Powershell, name: "example.com".into(), record_type: "A".into(), server: Some("1.1.1.1".into()),
            }).await.unwrap();
            println!("--- {method}: {} | parsed={} records={:?} err={:?}\n{}", r.command, r.parsed, r.records.iter().map(|x| &x.data).collect::<Vec<_>>(), r.error, r.raw.lines().take(12).collect::<Vec<_>>().join("\n"));
            assert!(r.error.is_none(), "{method} failed");
        }
        let mx = crate::net::dns_cli::dns_cli_query(crate::net::dns_cli::CliQuery {
            method: "resolve-dnsname".into(), env: ExecEnv::Powershell, name: "gmail.com".into(), record_type: "MX".into(), server: None,
        }).await.unwrap();
        println!("Resolve-DnsName MX: {:?}", mx.records);
        assert!(!mx.records.is_empty());
    }

    #[tokio::test]
    #[ignore]
    async fn whois_publicip() {
        let w = crate::net::whois::whois_lookup("github.com".into()).await.unwrap();
        println!("WHOIS servers: {:?}", w.iter().map(|x| &x.server).collect::<Vec<_>>());
        let ip = crate::net::public_ip::public_ip_lookup().await.unwrap();
        println!("public ip v4 present={} v6 present={} trace keys={:?}", ip.ipv4.is_some(), ip.ipv6.is_some(), ip.trace.keys().collect::<Vec<_>>());
    }

    #[tokio::test]
    #[ignore]
    async fn local_system() {
        let env = crate::env::env_detect().await.unwrap();
        println!("env: wsl_installed={} distros={} method={} pwsh={} git_bash={:?}", env.wsl_installed, env.distros.len(), env.detection_method, env.pwsh_available, env.git_bash);
        let ping = crate::process::run_capture(&crate::process::ProcessSpec::Program { env: ExecEnv::Powershell, program: "ping.exe".into(), args: vec!["-n".into(), "2".into(), "1.1.1.1".into()], cwd: None }, std::time::Duration::from_secs(20)).await.unwrap();
        println!("ping exit={:?}\n{}", ping.exit_code, ping.stdout.trim());
        let sh = crate::process::run_capture(&crate::process::ProcessSpec::Shell { env: ExecEnv::Cmd, command: "echo hello & echo åäö".into(), cwd: None }, std::time::Duration::from_secs(10)).await.unwrap();
        println!("cmd shell: {:?}", sh.stdout);
        let ps = crate::process::run_capture(&crate::process::ProcessSpec::Shell { env: ExecEnv::Powershell, command: "Write-Output \"ps $($PSVersionTable.PSVersion.Major) åäö\"".into(), cwd: None }, std::time::Duration::from_secs(20)).await.unwrap();
        println!("powershell shell: {:?} err={:?}", ps.stdout, ps.stderr);
        assert!(sh.stdout.contains("hello") && ps.stdout.contains("åäö"));
    }
}
