//! Local SQLite persistence: key/value UI state, history, snippets and saved commands.
//! The key/value state and history come from fizz-core; snippets and saved commands are Bloop's.

use crate::error::{AppError, AppResult};
use crate::util::now_ms;
use fizz_core::{history, kv};
use parking_lot::Mutex;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::path::Path;

/// Bloop's own tables. fizz-core adds the key/value and history tables.
const TABLES: &str = r#"
    CREATE TABLE IF NOT EXISTS snippets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        language TEXT NOT NULL DEFAULT 'plaintext',
        content TEXT NOT NULL,
        tags TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS saved_commands (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        command TEXT NOT NULL,
        env TEXT,
        description TEXT NOT NULL DEFAULT '',
        cwd TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
    );
"#;

pub struct Db(pub Mutex<Connection>);

impl Db {
    pub fn open(path: &Path) -> AppResult<Self> {
        Ok(Db(Mutex::new(fizz_core::store::open(path, TABLES)?)))
    }
}

// ----- key/value ------------------------------------------------------------

#[tauri::command]
pub fn kv_get(db: tauri::State<'_, Db>, key: String) -> AppResult<Option<String>> {
    Ok(kv::get(&db.0.lock(), &key)?)
}

#[tauri::command]
pub fn kv_set(db: tauri::State<'_, Db>, key: String, value: String) -> AppResult<()> {
    Ok(kv::set(&db.0.lock(), &key, &value)?)
}

#[tauri::command]
pub fn kv_remove(db: tauri::State<'_, Db>, key: String) -> AppResult<()> {
    Ok(kv::remove(&db.0.lock(), &key)?)
}

// ----- history --------------------------------------------------------------

#[tauri::command]
pub fn history_add(
    db: tauri::State<'_, Db>,
    kind: String,
    title: String,
    payload: serde_json::Value,
    keep: Option<u32>,
) -> AppResult<i64> {
    Ok(history::add(&db.0.lock(), &kind, &title, &payload, keep)?)
}

#[tauri::command]
pub fn history_list(db: tauri::State<'_, Db>, kind: Option<String>, limit: Option<u32>) -> AppResult<Vec<history::Entry>> {
    Ok(history::list(&db.0.lock(), kind.as_deref(), limit)?)
}

#[tauri::command]
pub fn history_delete(db: tauri::State<'_, Db>, id: i64) -> AppResult<()> {
    Ok(history::delete(&db.0.lock(), id)?)
}

#[tauri::command]
pub fn history_clear(db: tauri::State<'_, Db>, kind: Option<String>) -> AppResult<usize> {
    Ok(history::clear(&db.0.lock(), kind.as_deref())?)
}

#[tauri::command]
pub fn history_stats(db: tauri::State<'_, Db>) -> AppResult<Vec<(String, i64)>> {
    Ok(history::stats(&db.0.lock())?)
}

// ----- snippets -------------------------------------------------------------

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Snippet {
    pub id: Option<i64>,
    pub title: String,
    pub language: String,
    pub content: String,
    pub tags: String,
    #[serde(default)]
    pub created_at: i64,
    #[serde(default)]
    pub updated_at: i64,
}

#[tauri::command]
pub fn snippets_list(db: tauri::State<'_, Db>) -> AppResult<Vec<Snippet>> {
    let conn = db.0.lock();
    let mut stmt = conn.prepare(
        "SELECT id, title, language, content, tags, created_at, updated_at FROM snippets ORDER BY updated_at DESC",
    )?;
    let rows = stmt
        .query_map([], |r| {
            Ok(Snippet {
                id: r.get(0)?,
                title: r.get(1)?,
                language: r.get(2)?,
                content: r.get(3)?,
                tags: r.get(4)?,
                created_at: r.get(5)?,
                updated_at: r.get(6)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[tauri::command]
pub fn snippets_save(db: tauri::State<'_, Db>, snippet: Snippet) -> AppResult<i64> {
    let title = snippet.title.trim();
    if title.is_empty() {
        return Err(AppError::Invalid("Give the snippet a title.".into()));
    }
    let conn = db.0.lock();
    let now = now_ms();
    match snippet.id {
        Some(id) => {
            conn.execute(
                "UPDATE snippets SET title=?1, language=?2, content=?3, tags=?4, updated_at=?5 WHERE id=?6",
                params![title, snippet.language, snippet.content, snippet.tags, now, id],
            )?;
            Ok(id)
        }
        None => {
            conn.execute(
                "INSERT INTO snippets(title, language, content, tags, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,?5)",
                params![title, snippet.language, snippet.content, snippet.tags, now],
            )?;
            Ok(conn.last_insert_rowid())
        }
    }
}

#[tauri::command]
pub fn snippets_delete(db: tauri::State<'_, Db>, id: i64) -> AppResult<()> {
    db.0.lock().execute("DELETE FROM snippets WHERE id = ?1", [id])?;
    Ok(())
}

// ----- saved commands -------------------------------------------------------

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SavedCommand {
    pub id: Option<i64>,
    pub name: String,
    pub command: String,
    /// Serialized ExecEnv, or null to use the active environment.
    pub env: Option<serde_json::Value>,
    pub description: String,
    pub cwd: Option<String>,
    #[serde(default)]
    pub created_at: i64,
    #[serde(default)]
    pub updated_at: i64,
}

#[tauri::command]
pub fn commands_list(db: tauri::State<'_, Db>) -> AppResult<Vec<SavedCommand>> {
    let conn = db.0.lock();
    let mut stmt = conn.prepare(
        "SELECT id, name, command, env, description, cwd, created_at, updated_at FROM saved_commands ORDER BY name COLLATE NOCASE",
    )?;
    let rows = stmt
        .query_map([], |r| {
            let env: Option<String> = r.get(3)?;
            Ok(SavedCommand {
                id: r.get(0)?,
                name: r.get(1)?,
                command: r.get(2)?,
                env: env.and_then(|e| serde_json::from_str(&e).ok()),
                description: r.get(4)?,
                cwd: r.get(5)?,
                created_at: r.get(6)?,
                updated_at: r.get(7)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[tauri::command]
pub fn commands_save(db: tauri::State<'_, Db>, command: SavedCommand) -> AppResult<i64> {
    if command.name.trim().is_empty() || command.command.trim().is_empty() {
        return Err(AppError::Invalid("A saved command needs a name and a command line.".into()));
    }
    let conn = db.0.lock();
    let now = now_ms();
    let env = command.env.as_ref().map(|e| e.to_string());
    match command.id {
        Some(id) => {
            conn.execute(
                "UPDATE saved_commands SET name=?1, command=?2, env=?3, description=?4, cwd=?5, updated_at=?6 WHERE id=?7",
                params![command.name.trim(), command.command, env, command.description, command.cwd, now, id],
            )?;
            Ok(id)
        }
        None => {
            conn.execute(
                "INSERT INTO saved_commands(name, command, env, description, cwd, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?6)",
                params![command.name.trim(), command.command, env, command.description, command.cwd, now],
            )?;
            Ok(conn.last_insert_rowid())
        }
    }
}

#[tauri::command]
pub fn commands_delete(db: tauri::State<'_, Db>, id: i64) -> AppResult<()> {
    db.0.lock().execute("DELETE FROM saved_commands WHERE id = ?1", [id])?;
    Ok(())
}

// ----- export / import --------------------------------------------------------

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportBundle {
    pub app: String,
    pub format: u32,
    pub exported_at: i64,
    pub kv: Vec<(String, String)>,
    pub snippets: Vec<Snippet>,
    pub commands: Vec<SavedCommand>,
}

/// Collects settings, snippets and saved commands. History and editor contents
/// are intentionally excluded unless `include_workspace` is set.
#[tauri::command]
pub fn data_export(db: tauri::State<'_, Db>, include_workspace: bool) -> AppResult<ExportBundle> {
    let kv = {
        let conn = db.0.lock();
        let mut stmt = conn.prepare("SELECT key, value FROM kv ORDER BY key")?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            .collect::<Result<Vec<_>, _>>()?;
        rows.into_iter()
            .filter(|(k, _)| include_workspace || k == "bloop.settings")
            .collect()
    };
    Ok(ExportBundle {
        app: "bloop".into(),
        format: 1,
        exported_at: now_ms(),
        kv,
        snippets: snippets_list(db.clone())?,
        commands: commands_list(db)?,
    })
}

#[tauri::command]
pub fn data_import(db: tauri::State<'_, Db>, bundle: ExportBundle) -> AppResult<()> {
    if bundle.app != "bloop" {
        return Err(AppError::Invalid("This file is not a Bloop settings export.".into()));
    }
    let mut conn = db.0.lock();
    let tx = conn.transaction()?;
    let now = now_ms();
    for (k, v) in &bundle.kv {
        if !k.starts_with("bloop.") {
            continue;
        }
        tx.execute(
            "INSERT INTO kv(key, value, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
            params![k, v, now],
        )?;
    }
    for s in &bundle.snippets {
        tx.execute(
            "INSERT INTO snippets(title, language, content, tags, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,?5)",
            params![s.title, s.language, s.content, s.tags, now],
        )?;
    }
    for c in &bundle.commands {
        tx.execute(
            "INSERT INTO saved_commands(name, command, env, description, cwd, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?6)",
            params![c.name, c.command, c.env.as_ref().map(|e| e.to_string()), c.description, c.cwd, now],
        )?;
    }
    tx.commit()?;
    Ok(())
}

#[tauri::command]
pub fn data_reset(db: tauri::State<'_, Db>) -> AppResult<()> {
    db.0.lock().execute_batch("DELETE FROM kv; DELETE FROM history;")?;
    Ok(())
}
