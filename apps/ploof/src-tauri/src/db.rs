//! Ploof's database: the key/value state and history from fizz-core, plus the clean log, which is
//! also the quarantine index.

use rusqlite::Connection;
use std::path::Path;

/// Ploof's own tables.
///
/// Each clean is a row in `cleans`, and each path it found a row in `clean_items`. The rows stay
/// after the quarantine is emptied, so the log shows what was removed and from where.
pub const TABLES: &str = r#"
    CREATE TABLE IF NOT EXISTS cleans (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category TEXT NOT NULL,
        started_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS clean_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        clean_id INTEGER NOT NULL REFERENCES cleans(id),
        original_path TEXT NOT NULL,
        quarantine_path TEXT,
        bytes INTEGER NOT NULL,
        -- moving, quarantined, restored, emptied, deleted or skipped
        state TEXT NOT NULL,
        -- why an item was skipped or only partly deleted
        reason TEXT,
        changed_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS clean_items_state_idx ON clean_items(state, changed_at);
"#;

/// Opens Ploof's database, creating it and its tables if needed.
pub fn open(path: &Path) -> fizz_core::Result<Connection> {
    fizz_core::store::open(path, TABLES)
}

/// An in-memory database with every table, for tests.
#[cfg(test)]
pub fn in_memory() -> Connection {
    let conn = Connection::open_in_memory().unwrap();
    fizz_core::store::prepare(&conn, TABLES).unwrap();
    conn
}
