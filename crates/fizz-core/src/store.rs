//! Opens an app's SQLite database with the tables every Fizz app has.

use crate::Result;
use rusqlite::Connection;
use std::path::Path;

/// The tables for key/value state and history.
const SHARED_TABLES: &str = r#"
    CREATE TABLE IF NOT EXISTS kv (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        payload TEXT NOT NULL,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS history_kind_idx ON history(kind, created_at DESC);
"#;

/// Opens the database at `path`, creating its folder, and adds the shared tables and the app's
/// own `tables` if they are missing.
pub fn open(path: &Path, tables: &str) -> Result<Connection> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let conn = Connection::open(path)?;
    prepare(&conn, tables)?;
    Ok(conn)
}

/// Sets the pragmas and adds the shared tables and `tables` to an open connection.
pub fn prepare(conn: &Connection, tables: &str) -> Result<()> {
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA foreign_keys = ON;",
    )?;
    conn.execute_batch(SHARED_TABLES)?;
    conn.execute_batch(tables)?;
    Ok(())
}

/// Milliseconds since 1970, the time format in every table.
pub fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn open_creates_the_folder_and_the_tables() {
        let dir = std::env::temp_dir().join(format!("fizz-core-store-{}", std::process::id()));
        let path = dir.join("nested").join("app.db");
        let conn = open(&path, "CREATE TABLE IF NOT EXISTS extra (id INTEGER);").unwrap();
        let tables: Vec<String> = conn
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .collect::<std::result::Result<_, _>>()
            .unwrap();
        assert!(tables.contains(&"kv".into()));
        assert!(tables.contains(&"history".into()));
        assert!(tables.contains(&"extra".into()));
        drop(conn);
        // Opening again keeps what is there.
        open(&path, "").unwrap();
        std::fs::remove_dir_all(dir).unwrap();
    }
}
