//! Application and host information shown in the status bar and settings.

use serde::Serialize;
use tauri::Manager;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub version: String,
    pub os: String,
    pub arch: String,
    pub data_dir: String,
    pub hostname: String,
}

#[tauri::command]
pub fn app_info(app: tauri::AppHandle) -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION").into(),
        os: std::env::consts::OS.into(),
        arch: std::env::consts::ARCH.into(),
        data_dir: app.path().app_data_dir().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default(),
        hostname: std::env::var("COMPUTERNAME").unwrap_or_default(),
    }
}

#[tauri::command]
pub fn open_data_dir(app: tauri::AppHandle) -> crate::error::AppResult<()> {
    let dir = app.path().app_data_dir().map_err(|e| crate::error::AppError::Other(e.to_string()))?;
    std::process::Command::new("explorer.exe").arg(dir).spawn()?;
    Ok(())
}

/// Opens a web or mail link from the terminal or a document. Other kinds of links are refused.
#[tauri::command]
pub fn open_link(app: tauri::AppHandle, url: String) -> crate::error::AppResult<()> {
    fizz_shell::links::open(&app, &url).map_err(|e| match e {
        fizz_shell::links::LinkError::Open(message) => crate::error::AppError::Other(message),
        e => crate::error::AppError::Invalid(e.to_string()),
    })
}

/// The font Windows Terminal uses (often a Nerd Font for oh-my-posh/starship prompts), so Bloop's
/// terminal can render the same prompt glyphs without extra setup.
#[tauri::command]
pub fn terminal_font_hint() -> Option<String> {
    let local = std::env::var("LOCALAPPDATA").ok()?;
    let files = [
        format!("{local}\\Packages\\Microsoft.WindowsTerminal_8wekyb3d8bbwe\\LocalState\\settings.json"),
        format!("{local}\\Packages\\Microsoft.WindowsTerminalPreview_8wekyb3d8bbwe\\LocalState\\settings.json"),
        format!("{local}\\Microsoft\\Windows Terminal\\settings.json"),
    ];
    let face = regex::Regex::new(r#""(?:face|fontFace)"\s*:\s*"([^"]+)""#).ok()?;
    files
        .iter()
        .filter_map(|f| std::fs::read_to_string(f).ok())
        .find_map(|text| face.captures(&text).map(|c| c[1].to_string()))
}

#[cfg(test)]
mod tests {
    #[test]
    #[ignore]
    fn reads_windows_terminal_font() {
        println!("terminal font: {:?}", super::terminal_font_hint());
    }
}
