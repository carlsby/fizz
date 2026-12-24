//! Interactive terminal sessions backed by a real pseudo console (ConPTY on Windows).

use crate::env::wsl_exe;
use crate::error::{AppError, AppResult};
use crate::util::Utf8Stream;
use parking_lot::Mutex;
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use tauri::ipc::Channel;

struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
}

#[derive(Default)]
pub struct PtyRegistry {
    next: AtomicU64,
    sessions: Mutex<HashMap<u64, Session>>,
}

pub type SharedPty = Arc<PtyRegistry>;

#[derive(Clone, Serialize)]
#[serde(tag = "event", rename_all = "camelCase")]
pub enum PtyEvent {
    Data { data: String },
    Exit { code: Option<u32> },
}

/// A shell the terminal panel can start, like VS Code's terminal profiles.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum TerminalProfile {
    /// Windows PowerShell 5.1
    Powershell,
    /// PowerShell 7+
    Pwsh,
    Cmd,
    GitBash,
    /// The distribution's default login shell (bash, zsh, fish ...).
    Wsl { distro: String },
}

impl TerminalProfile {
    pub fn label(&self) -> String {
        match self {
            TerminalProfile::Powershell => "Windows PowerShell".into(),
            TerminalProfile::Pwsh => "PowerShell 7".into(),
            TerminalProfile::Cmd => "Command Prompt".into(),
            TerminalProfile::GitBash => "Git Bash".into(),
            TerminalProfile::Wsl { distro } => format!("{distro} (WSL)"),
        }
    }
}

fn shell_for(profile: &TerminalProfile, cwd: Option<&str>) -> AppResult<CommandBuilder> {
    let mut cmd = match profile {
        TerminalProfile::Powershell | TerminalProfile::Pwsh => {
            let mut c = CommandBuilder::new(if *profile == TerminalProfile::Pwsh { "pwsh.exe" } else { "powershell.exe" });
            c.arg("-NoLogo");
            c
        }
        TerminalProfile::Cmd => CommandBuilder::new("cmd.exe"),
        TerminalProfile::GitBash => {
            let exe = crate::env::find_git_bash().ok_or_else(|| AppError::NotFound("Git Bash was not found. Install Git for Windows to use it.".into()))?;
            let mut c = CommandBuilder::new(exe);
            c.args(["--login", "-i"]);
            // Keeps Git Bash in the requested folder instead of jumping to $HOME.
            c.env("CHERE_INVOKING", "1");
            c
        }
        TerminalProfile::Wsl { distro } => {
            crate::env::validate_distro(distro)?;
            let mut c = CommandBuilder::new(wsl_exe());
            c.args(["-d", distro.as_str()]);
            match cwd {
                Some(dir) if !dir.is_empty() => {
                    let linux = if dir.starts_with('/') { dir.to_string() } else { crate::env::windows_to_wsl(dir)? };
                    c.args(["--cd", &linux]);
                }
                _ => {
                    c.args(["--cd", "~"]);
                }
            }
            c
        }
    };
    if !matches!(profile, TerminalProfile::Wsl { .. }) {
        let dir = cwd
            .filter(|d| !d.is_empty() && std::path::Path::new(d).is_dir())
            .map(str::to_string)
            .or_else(|| std::env::var("USERPROFILE").ok());
        if let Some(dir) = dir {
            cmd.cwd(dir);
        }
    }
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    cmd.env("TERM_PROGRAM", "Bloop");
    Ok(cmd)
}

#[tauri::command]
pub fn pty_spawn(
    registry: tauri::State<'_, SharedPty>,
    profile: TerminalProfile,
    cols: u16,
    rows: u16,
    cwd: Option<String>,
    on_event: Channel<PtyEvent>,
) -> AppResult<u64> {
    let size = PtySize { rows: rows.max(2), cols: cols.max(10), pixel_width: 0, pixel_height: 0 };
    let pair = native_pty_system().openpty(size).map_err(|e| AppError::Other(format!("Could not open a pseudo console: {e}")))?;
    let cmd = shell_for(&profile, cwd.as_deref())?;
    let child = pair
        .slave
        .spawn_command(cmd)
        .map_err(|e| AppError::Other(format!("Could not start {}: {e}", profile.label())))?;
    drop(pair.slave);
    let mut reader = pair.master.try_clone_reader().map_err(|e| AppError::Other(e.to_string()))?;
    let writer = pair.master.take_writer().map_err(|e| AppError::Other(e.to_string()))?;

    let id = registry.next.fetch_add(1, Ordering::Relaxed) + 1;
    registry.sessions.lock().insert(id, Session { master: pair.master, writer, child });

    let reg = registry.inner().clone();
    std::thread::spawn(move || {
        let mut buf = [0u8; 8192];
        let mut decoder = Utf8Stream::default();
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let data = decoder.push(&buf[..n]);
                    if !data.is_empty() && on_event.send(PtyEvent::Data { data }).is_err() {
                        break;
                    }
                }
            }
        }
        let code = reg
            .sessions
            .lock()
            .remove(&id)
            .and_then(|mut s| s.child.wait().ok())
            .map(|s| s.exit_code());
        let _ = on_event.send(PtyEvent::Exit { code });
    });
    Ok(id)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Spawns a real ConPTY session, types a command and reads the echoed output.
    #[test]
    #[ignore]
    fn conpty_roundtrip() {
        for env in [TerminalProfile::Cmd, TerminalProfile::Powershell] {
            let pair = native_pty_system().openpty(PtySize { rows: 24, cols: 100, pixel_width: 0, pixel_height: 0 }).unwrap();
            let mut child = pair.slave.spawn_command(shell_for(&env, None).unwrap()).unwrap();
            drop(pair.slave);
            let mut reader = pair.master.try_clone_reader().unwrap();
            let mut writer = pair.master.take_writer().unwrap();
            let (tx, rx) = std::sync::mpsc::channel::<String>();
            std::thread::spawn(move || {
                let mut buf = [0u8; 4096];
                let mut dec = Utf8Stream::default();
                while let Ok(n) = reader.read(&mut buf) {
                    if n == 0 || tx.send(dec.push(&buf[..n])).is_err() {
                        break;
                    }
                }
            });
            std::thread::sleep(std::time::Duration::from_millis(1500));
            writer.write_all(b"echo bloop-pty-ok\r\n").unwrap();
            let deadline = std::time::Instant::now() + std::time::Duration::from_secs(10);
            let mut out = String::new();
            while std::time::Instant::now() < deadline && out.matches("bloop-pty-ok").count() < 2 {
                if let Ok(s) = rx.recv_timeout(std::time::Duration::from_millis(200)) {
                    out.push_str(&s);
                }
            }
            let _ = child.kill();
            println!("{}: received {} bytes, marker count {}", env.label(), out.len(), out.matches("bloop-pty-ok").count());
            assert!(out.matches("bloop-pty-ok").count() >= 2, "{} output: {out:?}", env.label());
        }
    }
}

#[tauri::command]
pub fn pty_write(registry: tauri::State<'_, SharedPty>, id: u64, data: String) -> AppResult<()> {
    let mut sessions = registry.sessions.lock();
    let s = sessions.get_mut(&id).ok_or_else(|| AppError::NotFound("Terminal session has ended.".into()))?;
    s.writer.write_all(data.as_bytes())?;
    s.writer.flush()?;
    Ok(())
}

#[tauri::command]
pub fn pty_resize(registry: tauri::State<'_, SharedPty>, id: u64, cols: u16, rows: u16) -> AppResult<()> {
    let sessions = registry.sessions.lock();
    if let Some(s) = sessions.get(&id) {
        s.master
            .resize(PtySize { rows: rows.max(2), cols: cols.max(10), pixel_width: 0, pixel_height: 0 })
            .map_err(|e| AppError::Other(e.to_string()))?;
    }
    Ok(())
}

#[tauri::command]
pub fn pty_kill(registry: tauri::State<'_, SharedPty>, id: u64) -> AppResult<()> {
    if let Some(s) = registry.sessions.lock().get_mut(&id) {
        let _ = s.child.kill();
    }
    Ok(())
}
