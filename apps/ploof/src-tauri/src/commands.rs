//! The Tauri commands the interface calls.
//!
//! The interface never sends a path to clean. A clean acts only on what the last scan of that
//! category found, minus the paths the user unticked, and every path is checked by `protect` again.

use crate::cleaners::{Finding, Registry, Safety, ScanContext};
use crate::error::{AppError, AppResult};
use crate::protect::Protector;
use crate::quarantine::{self, CleanRecord, Keep, Request, Selection};
use fizz_core::{history, kv};
use parking_lot::Mutex;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::Manager;

/// How many of a scan's largest findings the preview shows.
const PREVIEW_LIMIT: usize = 200;

pub struct AppState {
    /// The interface's saved state and history.
    pub ui_db: Mutex<Connection>,
    /// The clean log and quarantine index. A connection of its own, so a long clean does not hold
    /// up the interface.
    pub log_db: Mutex<Connection>,
    pub protector: Protector,
    pub registry: Registry,
    pub context: ScanContext,
    /// The last scan of each category, by cleaner id.
    pub scans: Mutex<HashMap<String, Vec<Finding>>>,
}

type State<'a> = tauri::State<'a, Arc<AppState>>;

async fn blocking<T: Send + 'static>(
    state: &State<'_>,
    work: impl FnOnce(&AppState) -> AppResult<T> + Send + 'static,
) -> AppResult<T> {
    let state = Arc::clone(state);
    tokio::task::spawn_blocking(move || work(&state))
        .await
        .map_err(|e| AppError::Other(e.to_string()))?
}

// ----- key/value and history (used by @fizz/hooks) --------------------------

#[tauri::command]
pub fn kv_get(state: State<'_>, key: String) -> AppResult<Option<String>> {
    Ok(kv::get(&state.ui_db.lock(), &key)?)
}

#[tauri::command]
pub fn kv_set(state: State<'_>, key: String, value: String) -> AppResult<()> {
    Ok(kv::set(&state.ui_db.lock(), &key, &value)?)
}

#[tauri::command]
pub fn kv_remove(state: State<'_>, key: String) -> AppResult<()> {
    Ok(kv::remove(&state.ui_db.lock(), &key)?)
}

#[tauri::command]
pub fn history_add(
    state: State<'_>,
    kind: String,
    title: String,
    payload: serde_json::Value,
    keep: Option<u32>,
) -> AppResult<i64> {
    Ok(history::add(
        &state.ui_db.lock(),
        &kind,
        &title,
        &payload,
        keep,
    )?)
}

#[tauri::command]
pub fn history_list(
    state: State<'_>,
    kind: Option<String>,
    limit: Option<u32>,
) -> AppResult<Vec<history::Entry>> {
    Ok(history::list(&state.ui_db.lock(), kind.as_deref(), limit)?)
}

#[tauri::command]
pub fn history_delete(state: State<'_>, id: i64) -> AppResult<()> {
    Ok(history::delete(&state.ui_db.lock(), id)?)
}

#[tauri::command]
pub fn history_clear(state: State<'_>, kind: Option<String>) -> AppResult<()> {
    history::clear(&state.ui_db.lock(), kind.as_deref())?;
    Ok(())
}

// ----- cleaners -------------------------------------------------------------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanerInfo {
    id: &'static str,
    safety: Safety,
    skips_quarantine_by_default: bool,
    needs_admin: bool,
}

#[tauri::command]
pub fn cleaners_list(state: State<'_>) -> Vec<CleanerInfo> {
    state
        .registry
        .all()
        .map(|c| CleanerInfo {
            id: c.id(),
            safety: c.safety(),
            skips_quarantine_by_default: c.skips_quarantine_by_default(),
            needs_admin: c.needs_admin(),
        })
        .collect()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanResult {
    id: String,
    bytes: u64,
    count: usize,
    /// The largest findings, largest first.
    largest: Vec<Finding>,
}

#[tauri::command]
pub async fn cleaner_scan(state: State<'_>, id: String) -> AppResult<ScanResult> {
    blocking(&state, move |state| {
        let cleaner = state
            .registry
            .get(&id)
            .ok_or_else(|| AppError::Invalid(id.clone()))?;
        let mut found = cleaner.scan(&state.context)?;
        found.sort_by_key(|f| std::cmp::Reverse(f.bytes));
        let result = ScanResult {
            id: id.clone(),
            bytes: found.iter().map(|f| f.bytes).sum(),
            count: found.len(),
            largest: found.iter().take(PREVIEW_LIMIT).cloned().collect(),
        };
        state.scans.lock().insert(id, found);
        Ok(result)
    })
    .await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanResult {
    clean_id: i64,
    done: usize,
    bytes: u64,
    quarantined: bool,
    skipped: Vec<Skipped>,
}

#[derive(Serialize)]
pub struct Skipped {
    path: String,
    reason: String,
}

#[tauri::command]
pub async fn cleaner_clean(
    state: State<'_>,
    id: String,
    skip_quarantine: bool,
    exclude: Vec<String>,
) -> AppResult<CleanResult> {
    blocking(&state, move |state| {
        let found = state.scans.lock().remove(&id).ok_or(AppError::NotScanned)?;
        let exclude: HashSet<PathBuf> = exclude.into_iter().map(PathBuf::from).collect();
        let items: Vec<Finding> = found
            .into_iter()
            .filter(|f| !exclude.contains(&f.path))
            .collect();
        let outcome = quarantine::clean(
            &state.log_db.lock(),
            &state.protector,
            &quarantine_folder,
            &Request {
                category: &id,
                items: &items,
                skip_quarantine,
            },
        )?;
        Ok(CleanResult {
            clean_id: outcome.clean_id,
            done: outcome.done,
            bytes: outcome.bytes,
            quarantined: !skip_quarantine,
            skipped: outcome
                .skipped
                .into_iter()
                .map(|(path, reason)| Skipped {
                    path: display(&path),
                    reason,
                })
                .collect(),
        })
    })
    .await
}

/// The quarantine folder on a path's drive, created hidden the first time.
fn quarantine_folder(path: &Path) -> PathBuf {
    let folder = quarantine::drive_folder(path);
    if !folder.exists() && std::fs::create_dir_all(&folder).is_ok() {
        hide(&folder);
    }
    folder
}

#[cfg(windows)]
fn hide(path: &Path) {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::{FILE_ATTRIBUTE_HIDDEN, SetFileAttributesW};
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    unsafe { SetFileAttributesW(wide.as_ptr(), FILE_ATTRIBUTE_HIDDEN) };
}

#[cfg(not(windows))]
fn hide(_: &Path) {}

/// A path as the user knows it, without the `\\?\` prefix resolved paths have.
fn display(path: &Path) -> String {
    let text = path.to_string_lossy();
    text.strip_prefix(r"\\?\").unwrap_or(&text).to_string()
}

// ----- quarantine -----------------------------------------------------------

#[tauri::command]
pub fn quarantine_size(state: State<'_>) -> AppResult<u64> {
    Ok(quarantine::size(&state.log_db.lock())?)
}

#[tauri::command]
pub fn quarantine_cleans(state: State<'_>, limit: Option<u32>) -> AppResult<Vec<CleanRecord>> {
    let mut cleans = quarantine::cleans(&state.log_db.lock(), limit.unwrap_or(100))?;
    for item in cleans.iter_mut().flat_map(|c| c.items.iter_mut()) {
        item.original_path = display(Path::new(&item.original_path));
    }
    Ok(cleans)
}

#[tauri::command]
pub async fn quarantine_restore(state: State<'_>, item_id: i64) -> AppResult<()> {
    blocking(&state, move |state| {
        Ok(quarantine::restore(&state.log_db.lock(), item_id)?)
    })
    .await
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum EmptyWhat {
    All,
    Clean { id: i64 },
    Items { ids: Vec<i64> },
}

#[tauri::command]
pub async fn quarantine_empty(state: State<'_>, what: EmptyWhat) -> AppResult<u64> {
    let selection = match what {
        EmptyWhat::All => Selection::All,
        EmptyWhat::Clean { id } => Selection::Clean(id),
        EmptyWhat::Items { ids } => Selection::Items(ids),
    };
    blocking(&state, move |state| {
        Ok(quarantine::empty(&state.log_db.lock(), &selection)?)
    })
    .await
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum KeepFor {
    Immediately,
    Days { days: u32 },
    UpTo { bytes: u64 },
}

#[tauri::command]
pub async fn quarantine_expire(state: State<'_>, keep: KeepFor) -> AppResult<u64> {
    let keep = match keep {
        KeepFor::Immediately => Keep::Immediately,
        KeepFor::Days { days } => Keep::Days(days),
        KeepFor::UpTo { bytes } => Keep::UpTo(bytes),
    };
    blocking(&state, move |state| {
        Ok(quarantine::expire(
            &state.log_db.lock(),
            keep,
            fizz_core::store::now_ms(),
        )?)
    })
    .await
}

// ----- system ---------------------------------------------------------------

#[tauri::command]
pub async fn drives_list() -> Vec<crate::drives::Drive> {
    tokio::task::spawn_blocking(crate::drives::list)
        .await
        .unwrap_or_default()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    version: String,
    data_dir: String,
}

#[tauri::command]
pub fn app_info(app: tauri::AppHandle) -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION").into(),
        data_dir: app
            .path()
            .app_data_dir()
            .map(|p| display(&p))
            .unwrap_or_default(),
    }
}

#[tauri::command]
pub fn open_data_dir(app: tauri::AppHandle) -> AppResult<()> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Other(e.to_string()))?;
    std::process::Command::new("explorer.exe")
        .arg(dir)
        .spawn()?;
    Ok(())
}

#[tauri::command]
pub fn open_link(app: tauri::AppHandle, url: String) -> AppResult<()> {
    fizz_shell::links::open(&app, &url).map_err(|e| match e {
        fizz_shell::links::LinkError::Open(message) => AppError::Other(message),
        e => AppError::Invalid(e.to_string()),
    })
}
