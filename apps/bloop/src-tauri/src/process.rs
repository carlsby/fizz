//! Process execution with live output streaming and cancellation.
//!
//! Programs are always started with an explicit argument vector. The only place a
//! command *string* is handed to a shell is `ProcessSpec::Shell`, which exists for
//! commands the user typed themselves (command runner / saved commands).

use crate::env::{wsl_exe, ExecEnv};
use crate::error::{AppError, AppResult};
use crate::util::decode_output;
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use tokio::io::{AsyncBufReadExt, AsyncRead, BufReader};
use tokio::sync::oneshot;

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum ProcessSpec {
    /// Run a program directly with arguments (no shell involved).
    Program { env: ExecEnv, program: String, args: Vec<String>, cwd: Option<String> },
    /// Run a command line typed by the user in the environment's shell.
    Shell { env: ExecEnv, command: String, cwd: Option<String> },
}

impl ProcessSpec {
    pub fn env(&self) -> &ExecEnv {
        match self {
            ProcessSpec::Program { env, .. } | ProcessSpec::Shell { env, .. } => env,
        }
    }

    /// Human readable description of what is executed, shown in the UI.
    pub fn display(&self) -> String {
        match self {
            ProcessSpec::Program { program, args, .. } => {
                let mut s = program.clone();
                for a in args {
                    s.push(' ');
                    if a.contains(' ') || a.is_empty() {
                        s.push_str(&format!("\"{a}\""));
                    } else {
                        s.push_str(a);
                    }
                }
                s
            }
            ProcessSpec::Shell { command, .. } => command.clone(),
        }
    }

    pub fn build(&self) -> AppResult<tokio::process::Command> {
        self.env().validate()?;
        let mut std_cmd = match self {
            ProcessSpec::Program { env, program, args, cwd } => {
                if program.trim().is_empty() || program.starts_with('-') {
                    return Err(AppError::Invalid("Invalid program name.".into()));
                }
                match env {
                    ExecEnv::Wsl { distro } => {
                        let mut c = std::process::Command::new(wsl_exe());
                        c.args(["-d", distro]);
                        if let Some(dir) = cwd.as_deref().filter(|d| !d.is_empty()) {
                            c.args(["--cd", dir]);
                        }
                        c.arg("-e").arg(program).args(args);
                        c
                    }
                    _ => {
                        let mut c = std::process::Command::new(program);
                        c.args(args);
                        if let Some(dir) = cwd.as_deref().filter(|d| !d.is_empty()) {
                            c.current_dir(dir);
                        }
                        c
                    }
                }
            }
            ProcessSpec::Shell { env, command, cwd } => {
                if command.trim().is_empty() {
                    return Err(AppError::Invalid("Enter a command to run.".into()));
                }
                let mut c = match env {
                    ExecEnv::Powershell => {
                        let mut c = std::process::Command::new("powershell.exe");
                        let script = format!(
                            "$ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $OutputEncoding=[System.Text.Encoding]::UTF8; {command}"
                        );
                        c.args(["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand"]);
                        c.arg(crate::util::ps_encode(&script));
                        c
                    }
                    ExecEnv::Cmd => {
                        let mut c = std::process::Command::new("cmd.exe");
                        #[cfg(windows)]
                        {
                            use std::os::windows::process::CommandExt;
                            // cmd.exe has its own quoting rules; pass the user's line verbatim.
                            c.raw_arg(format!("/D /S /C \"{command}\""));
                        }
                        #[cfg(not(windows))]
                        c.args(["/C", command]);
                        c
                    }
                    ExecEnv::Wsl { distro } => {
                        let mut c = std::process::Command::new(wsl_exe());
                        c.args(["-d", distro]);
                        if let Some(dir) = cwd.as_deref().filter(|d| !d.is_empty()) {
                            c.args(["--cd", dir]);
                        }
                        // The command is passed as a positional parameter, never spliced into the script.
                        c.args([
                            "-e",
                            "sh",
                            "-c",
                            "if command -v bash >/dev/null 2>&1; then exec bash -lc \"$1\"; else exec sh -lc \"$1\"; fi",
                            "bloop",
                            command,
                        ]);
                        c
                    }
                };
                if !env.is_wsl() {
                    if let Some(dir) = cwd.as_deref().filter(|d| !d.is_empty()) {
                        c.current_dir(dir);
                    }
                }
                c
            }
        };
        std_cmd.env("WSL_UTF8", "1");
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            std_cmd.creation_flags(crate::util::CREATE_NO_WINDOW);
        }
        let mut cmd = tokio::process::Command::from(std_cmd);
        cmd.stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .kill_on_drop(true);
        Ok(cmd)
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "event", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum ProcessEvent {
    Started { id: u64, pid: Option<u32>, command: String, env_label: String },
    Stdout { line: String },
    Stderr { line: String },
    Exit { code: Option<i32>, duration_ms: u64, cancelled: bool },
}

#[derive(Default)]
pub struct ProcessRegistry {
    next: AtomicU64,
    running: Mutex<HashMap<u64, (Option<u32>, oneshot::Sender<()>)>>,
}

pub type SharedRegistry = Arc<ProcessRegistry>;

async fn pump<R: AsyncRead + Unpin>(reader: R, channel: Channel<ProcessEvent>, is_err: bool) {
    let mut reader = BufReader::new(reader);
    let mut buf = Vec::with_capacity(512);
    loop {
        buf.clear();
        match reader.read_until(b'\n', &mut buf).await {
            Ok(0) | Err(_) => break,
            Ok(_) => {
                let line = decode_output(&buf);
                let line = line.trim_end_matches(['\r', '\n']).to_string();
                if is_err && (line.starts_with("#< CLIXML") || line.starts_with("<Objs ")) {
                    continue;
                }
                let ev = if is_err { ProcessEvent::Stderr { line } } else { ProcessEvent::Stdout { line } };
                if channel.send(ev).is_err() {
                    break;
                }
            }
        }
    }
}

fn kill_tree(pid: u32) {
    // Terminates the whole tree (e.g. wsl.exe and its children, or ping under cmd).
    let _ = crate::util::std_command("taskkill.exe").args(["/T", "/F", "/PID", &pid.to_string()]).output();
}

#[tauri::command]
pub async fn process_spawn(
    registry: tauri::State<'_, SharedRegistry>,
    spec: ProcessSpec,
    on_event: Channel<ProcessEvent>,
) -> AppResult<u64> {
    let registry = registry.inner().clone();
    let mut cmd = spec.build()?;
    let started = Instant::now();
    let mut child = cmd.spawn().map_err(|e| spawn_error(&spec, e))?;
    let id = registry.next.fetch_add(1, Ordering::Relaxed) + 1;
    let pid = child.id();
    let (tx, rx) = oneshot::channel::<()>();
    registry.running.lock().insert(id, (pid, tx));

    let _ = on_event.send(ProcessEvent::Started { id, pid, command: spec.display(), env_label: spec.env().label() });

    let stdout = child.stdout.take().expect("piped stdout");
    let stderr = child.stderr.take().expect("piped stderr");
    let out_task = tokio::spawn(pump(stdout, on_event.clone(), false));
    let err_task = tokio::spawn(pump(stderr, on_event.clone(), true));

    tokio::spawn(async move {
        let mut cancelled = false;
        let status = tokio::select! {
            s = child.wait() => s.ok(),
            _ = rx => {
                cancelled = true;
                if let Some(pid) = pid { kill_tree(pid); }
                let _ = child.kill().await;
                child.wait().await.ok()
            }
        };
        let _ = tokio::time::timeout(Duration::from_secs(2), async {
            let _ = out_task.await;
            let _ = err_task.await;
        })
        .await;
        registry.running.lock().remove(&id);
        let _ = on_event.send(ProcessEvent::Exit {
            code: status.and_then(|s| s.code()),
            duration_ms: started.elapsed().as_millis() as u64,
            cancelled,
        });
    });
    Ok(id)
}

#[tauri::command]
pub fn process_kill(registry: tauri::State<'_, SharedRegistry>, id: u64) -> AppResult<bool> {
    if let Some((_, tx)) = registry.running.lock().remove(&id) {
        let _ = tx.send(());
        Ok(true)
    } else {
        Ok(false)
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureResult {
    pub command: String,
    pub env_label: String,
    pub stdout: String,
    pub stderr: String,
    pub exit_code: Option<i32>,
    pub duration_ms: u64,
    pub timed_out: bool,
}

/// Runs a process to completion and captures its output.
pub async fn run_capture(spec: &ProcessSpec, timeout: Duration) -> AppResult<CaptureResult> {
    let mut cmd = spec.build()?;
    let started = Instant::now();
    let child = cmd.spawn().map_err(|e| spawn_error(spec, e))?;
    let pid = child.id();
    match tokio::time::timeout(timeout, child.wait_with_output()).await {
        Ok(out) => {
            let out = out?;
            Ok(CaptureResult {
                command: spec.display(),
                env_label: spec.env().label(),
                stdout: decode_output(&out.stdout),
                stderr: clean_stderr(decode_output(&out.stderr)),
                exit_code: out.status.code(),
                duration_ms: started.elapsed().as_millis() as u64,
                timed_out: false,
            })
        }
        Err(_) => {
            if let Some(pid) = pid {
                kill_tree(pid);
            }
            Ok(CaptureResult {
                command: spec.display(),
                env_label: spec.env().label(),
                stdout: String::new(),
                stderr: format!("Timed out after {} s.", timeout.as_secs()),
                exit_code: None,
                duration_ms: started.elapsed().as_millis() as u64,
                timed_out: true,
            })
        }
    }
}

#[tauri::command]
pub async fn process_run(spec: ProcessSpec, timeout_ms: Option<u64>) -> AppResult<CaptureResult> {
    run_capture(&spec, Duration::from_millis(timeout_ms.unwrap_or(60_000).clamp(1000, 600_000))).await
}

/// PowerShell serializes progress records as CLIXML on redirected stderr; keep only real errors.
fn clean_stderr(s: String) -> String {
    if !s.starts_with("#< CLIXML") {
        return s;
    }
    s.split("<S S=\"Error\">")
        .skip(1)
        .filter_map(|p| p.split("</S>").next())
        .collect::<String>()
        .replace("_x000D__x000A_", "\n")
        .trim()
        .to_string()
}

fn spawn_error(spec: &ProcessSpec, e: std::io::Error) -> AppError {
    if e.kind() == std::io::ErrorKind::NotFound {
        let what = match spec {
            ProcessSpec::Program { program, .. } => program.clone(),
            ProcessSpec::Shell { env, .. } => env.label(),
        };
        AppError::NotFound(format!("Could not start \"{what}\": it was not found on this system."))
    } else {
        AppError::Io(e)
    }
}
