//! Execution environments: Windows PowerShell, Command Prompt and WSL distributions.

use crate::error::{AppError, AppResult};
use crate::util::{decode_output, std_command};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ExecEnv {
    Powershell,
    Cmd,
    Wsl { distro: String },
}

impl ExecEnv {
    pub fn label(&self) -> String {
        match self {
            ExecEnv::Powershell => "Windows · PowerShell".into(),
            ExecEnv::Cmd => "Windows · Command Prompt".into(),
            ExecEnv::Wsl { distro } => format!("WSL · {distro}"),
        }
    }
    pub fn is_wsl(&self) -> bool {
        matches!(self, ExecEnv::Wsl { .. })
    }
    pub fn validate(&self) -> AppResult<()> {
        if let ExecEnv::Wsl { distro } = self {
            validate_distro(distro)?;
        }
        Ok(())
    }
}

pub fn validate_distro(name: &str) -> AppResult<()> {
    let ok = !name.is_empty()
        && name.len() <= 128
        && !name.starts_with('-')
        && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | ' '));
    if ok {
        Ok(())
    } else {
        Err(AppError::Invalid(format!("\"{name}\" is not a valid WSL distribution name.")))
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WslDistro {
    pub name: String,
    pub is_default: bool,
    pub version: Option<u32>,
    pub base_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnvironmentInfo {
    pub wsl_installed: bool,
    pub distros: Vec<WslDistro>,
    pub detection_method: String,
    pub detection_error: Option<String>,
    pub pwsh_available: bool,
    /// Path to Git for Windows' bash.exe, if installed.
    pub git_bash: Option<String>,
}

pub fn wsl_exe() -> std::path::PathBuf {
    let root = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".into());
    std::path::Path::new(&root).join("System32").join("wsl.exe")
}

/// Reads distributions from the per-user Lxss registry key. This is locale
/// independent and does not start the WSL VM.
#[cfg(windows)]
fn distros_from_registry() -> Option<Vec<WslDistro>> {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    let lxss = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Lxss")
        .ok()?;
    let default_guid: String = lxss.get_value("DefaultDistribution").unwrap_or_default();
    let mut out = Vec::new();
    for guid in lxss.enum_keys().flatten() {
        let Ok(key) = lxss.open_subkey(&guid) else { continue };
        let Ok(name) = key.get_value::<String, _>("DistributionName") else { continue };
        let version: Option<u32> = key.get_value("Version").ok();
        let base_path: Option<String> = key.get_value("BasePath").ok();
        out.push(WslDistro { is_default: guid.eq_ignore_ascii_case(&default_guid), name, version, base_path });
    }
    out.sort_by(|a, b| b.is_default.cmp(&a.is_default).then(a.name.cmp(&b.name)));
    Some(out)
}

#[cfg(not(windows))]
fn distros_from_registry() -> Option<Vec<WslDistro>> {
    None
}

/// Fallback: `wsl.exe --list --quiet`. Output is UTF-16LE unless WSL_UTF8=1.
fn distros_from_cli() -> AppResult<Vec<WslDistro>> {
    let out = std_command(&wsl_exe().to_string_lossy())
        .args(["--list", "--quiet"])
        .env("WSL_UTF8", "1")
        .output()?;
    if !out.status.success() {
        // No distributions installed yields a non-zero exit code with a localized message.
        return Ok(vec![]);
    }
    let text = decode_output(&out.stdout);
    let mut list: Vec<WslDistro> = text
        .lines()
        .map(|l| l.trim().trim_matches('\0'))
        .filter(|l| !l.is_empty())
        .map(|name| WslDistro { name: name.to_string(), is_default: false, version: None, base_path: None })
        .collect();
    if let Some(first) = list.first_mut() {
        // `--list` prints the default distribution first.
        first.is_default = true;
    }
    Ok(list)
}

#[tauri::command]
pub async fn env_detect() -> AppResult<EnvironmentInfo> {
    tauri::async_runtime::spawn_blocking(|| {
        let wsl_installed = wsl_exe().exists();
        let pwsh_available = which("pwsh.exe");
        let git_bash = find_git_bash();
        if !wsl_installed {
            return EnvironmentInfo {
                wsl_installed,
                distros: vec![],
                detection_method: "none".into(),
                detection_error: None,
                pwsh_available,
                git_bash: git_bash.clone(),
            };
        }
        match distros_from_registry() {
            Some(list) if !list.is_empty() => EnvironmentInfo {
                wsl_installed,
                distros: list,
                detection_method: "registry".into(),
                detection_error: None,
                pwsh_available,
                git_bash: git_bash.clone(),
            },
            _ => match distros_from_cli() {
                Ok(list) => EnvironmentInfo {
                    wsl_installed,
                    distros: list,
                    detection_method: "wsl.exe --list".into(),
                    detection_error: None,
                    pwsh_available,
                    git_bash: git_bash.clone(),
                },
                Err(e) => EnvironmentInfo {
                    wsl_installed,
                    distros: vec![],
                    detection_method: "wsl.exe --list".into(),
                    detection_error: Some(e.to_string()),
                    pwsh_available,
                    git_bash: git_bash.clone(),
                },
            },
        }
    })
    .await
    .map_err(|e| AppError::Other(e.to_string()))
}

/// Git for Windows' login shell, from the usual install locations.
pub fn find_git_bash() -> Option<String> {
    let mut roots: Vec<String> = ["ProgramFiles", "ProgramW6432", "ProgramFiles(x86)"].iter().filter_map(|v| std::env::var(v).ok()).collect();
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        roots.push(format!("{local}\\Programs"));
    }
    roots
        .into_iter()
        .map(|r| std::path::Path::new(&r).join("Git").join("bin").join("bash.exe"))
        .find(|p| p.is_file())
        .map(|p| p.to_string_lossy().into_owned())
}

pub fn which(exe: &str) -> bool {
    std::env::var_os("PATH")
        .map(|p| std::env::split_paths(&p).any(|d| d.join(exe).is_file()))
        .unwrap_or(false)
}

// ---------------------------------------------------------------------------
// Path conversion
// ---------------------------------------------------------------------------

/// Converts a Windows path into the path a WSL distribution sees.
/// `C:\Users\me` → `/mnt/c/Users/me`, `\\wsl.localhost\Ubuntu\home` → `/home`.
pub fn windows_to_wsl(path: &str) -> AppResult<String> {
    let p = path.trim().trim_matches('"');
    if p.is_empty() {
        return Err(AppError::Invalid("Enter a path to convert.".into()));
    }
    let lower = p.to_ascii_lowercase().replace('/', "\\");
    for prefix in ["\\\\wsl.localhost\\", "\\\\wsl$\\"] {
        if lower.starts_with(prefix) {
            let rest = &p.replace('/', "\\")[prefix.len()..];
            let after_distro = rest.find('\\').map(|i| &rest[i..]).unwrap_or("\\");
            return Ok(after_distro.replace('\\', "/"));
        }
    }
    let bytes = p.as_bytes();
    if bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
        let drive = (bytes[0] as char).to_ascii_lowercase();
        let rest = p[2..].replace('\\', "/");
        let rest = rest.trim_start_matches('/');
        return Ok(if rest.is_empty() { format!("/mnt/{drive}") } else { format!("/mnt/{drive}/{rest}") });
    }
    if p.starts_with("\\\\") {
        return Err(AppError::Unsupported(
            "Network (UNC) shares are not mounted in WSL by default. Mount the share inside WSL first.".into(),
        ));
    }
    Err(AppError::Invalid("Not an absolute Windows path (expected e.g. C:\\folder).".into()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_windows_to_wsl() {
        assert_eq!(windows_to_wsl("C:\\Users\\me").unwrap(), "/mnt/c/Users/me");
        assert_eq!(windows_to_wsl("d:/code/x").unwrap(), "/mnt/d/code/x");
        assert_eq!(windows_to_wsl("C:\\").unwrap(), "/mnt/c");
        assert_eq!(windows_to_wsl("\\\\wsl.localhost\\Ubuntu\\home\\me").unwrap(), "/home/me");
        assert_eq!(windows_to_wsl("\\\\wsl$\\Debian\\etc").unwrap(), "/etc");
        assert!(windows_to_wsl("relative\\path").is_err());
    }

    #[test]
    fn distro_validation() {
        assert!(validate_distro("Ubuntu-22.04").is_ok());
        assert!(validate_distro("-d evil").is_err());
        assert!(validate_distro("a&b").is_err());
    }
}
