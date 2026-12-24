//! Key/value state, such as settings and the open tabs. Values are text, usually JSON.

use crate::store::now_ms;
use crate::{Error, Result};
use rusqlite::{Connection, OptionalExtension, params};

/// The largest value that can be stored.
pub const MAX_VALUE: usize = 32 * 1024 * 1024;

pub fn get(conn: &Connection, key: &str) -> Result<Option<String>> {
    Ok(conn
        .query_row("SELECT value FROM kv WHERE key = ?1", [key], |r| r.get(0))
        .optional()?)
}

pub fn set(conn: &Connection, key: &str, value: &str) -> Result<()> {
    if value.len() > MAX_VALUE {
        return Err(Error::Invalid(
            "Value is too large to store (32 MB limit).".into(),
        ));
    }
    conn.execute(
        "INSERT INTO kv(key, value, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        params![key, value, now_ms()],
    )?;
    Ok(())
}

pub fn remove(conn: &Connection, key: &str) -> Result<()> {
    conn.execute("DELETE FROM kv WHERE key = ?1", [key])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        crate::store::prepare(&conn, "").unwrap();
        conn
    }

    #[test]
    fn set_get_and_remove() {
        let conn = db();
        assert_eq!(get(&conn, "a").unwrap(), None);
        set(&conn, "a", "1").unwrap();
        set(&conn, "a", "2").unwrap();
        assert_eq!(get(&conn, "a").unwrap().as_deref(), Some("2"));
        remove(&conn, "a").unwrap();
        assert_eq!(get(&conn, "a").unwrap(), None);
    }

    #[test]
    fn refuses_values_over_the_limit() {
        let conn = db();
        let big = "x".repeat(MAX_VALUE + 1);
        assert!(matches!(set(&conn, "a", &big), Err(Error::Invalid(_))));
        assert_eq!(get(&conn, "a").unwrap(), None);
    }
}
