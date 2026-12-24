//! History lists, one per kind, such as the requests an app has run.

use crate::Result;
use crate::store::now_ms;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: i64,
    pub kind: String,
    pub title: String,
    pub payload: serde_json::Value,
    pub created_at: i64,
}

/// Adds an entry and keeps the newest `keep` of its kind (500 if not given). An entry with the
/// same title as the newest one replaces it, so running the same thing again does not fill the list.
pub fn add(
    conn: &Connection,
    kind: &str,
    title: &str,
    payload: &serde_json::Value,
    keep: Option<u32>,
) -> Result<i64> {
    let last: Option<(i64, String)> = conn
        .query_row(
            "SELECT id, title FROM history WHERE kind = ?1 ORDER BY id DESC LIMIT 1",
            [kind],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let id = match last {
        Some((id, last_title)) if last_title == title => {
            conn.execute(
                "UPDATE history SET payload = ?1, created_at = ?2 WHERE id = ?3",
                params![payload.to_string(), now_ms(), id],
            )?;
            id
        }
        _ => {
            conn.execute(
                "INSERT INTO history(kind, title, payload, created_at) VALUES (?1, ?2, ?3, ?4)",
                params![kind, title, payload.to_string(), now_ms()],
            )?;
            conn.last_insert_rowid()
        }
    };
    let keep = keep.unwrap_or(500).max(1);
    conn.execute(
        "DELETE FROM history WHERE kind = ?1 AND id NOT IN
         (SELECT id FROM history WHERE kind = ?1 ORDER BY id DESC LIMIT ?2)",
        params![kind, keep],
    )?;
    Ok(id)
}

/// The newest entries first, of one kind or of all, at most `limit` (200 if not given, 5000 at most).
pub fn list(conn: &Connection, kind: Option<&str>, limit: Option<u32>) -> Result<Vec<Entry>> {
    let limit = limit.unwrap_or(200).min(5000);
    let mut stmt = conn.prepare(
        "SELECT id, kind, title, payload, created_at FROM history
         WHERE (?1 IS NULL OR kind = ?1) ORDER BY created_at DESC, id DESC LIMIT ?2",
    )?;
    let rows = stmt
        .query_map(params![kind, limit], |r| {
            let payload: String = r.get(3)?;
            Ok(Entry {
                id: r.get(0)?,
                kind: r.get(1)?,
                title: r.get(2)?,
                payload: serde_json::from_str(&payload).unwrap_or(serde_json::Value::Null),
                created_at: r.get(4)?,
            })
        })?
        .collect::<std::result::Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn delete(conn: &Connection, id: i64) -> Result<()> {
    conn.execute("DELETE FROM history WHERE id = ?1", [id])?;
    Ok(())
}

/// Removes the entries of one kind, or all of them, and returns how many were removed.
pub fn clear(conn: &Connection, kind: Option<&str>) -> Result<usize> {
    Ok(conn.execute(
        "DELETE FROM history WHERE (?1 IS NULL OR kind = ?1)",
        params![kind],
    )?)
}

/// The number of entries of each kind.
pub fn stats(conn: &Connection) -> Result<Vec<(String, i64)>> {
    let mut stmt =
        conn.prepare("SELECT kind, COUNT(*) FROM history GROUP BY kind ORDER BY kind")?;
    let rows = stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<std::result::Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        crate::store::prepare(&conn, "").unwrap();
        conn
    }

    fn titles(conn: &Connection, kind: Option<&str>) -> Vec<String> {
        list(conn, kind, None)
            .unwrap()
            .into_iter()
            .map(|e| e.title)
            .collect()
    }

    #[test]
    fn the_same_title_twice_replaces_the_newest() {
        let conn = db();
        let first = add(&conn, "dns", "a", &json!(1), None).unwrap();
        let again = add(&conn, "dns", "a", &json!(2), None).unwrap();
        assert_eq!(first, again);
        add(&conn, "dns", "b", &json!(3), None).unwrap();
        add(&conn, "dns", "a", &json!(4), None).unwrap();
        assert_eq!(titles(&conn, Some("dns")), ["a", "b", "a"]);
        assert_eq!(list(&conn, Some("dns"), None).unwrap()[2].payload, json!(2));
    }

    #[test]
    fn keeps_the_newest_of_each_kind() {
        let conn = db();
        for title in ["1", "2", "3", "4"] {
            add(&conn, "dns", title, &json!(null), Some(2)).unwrap();
        }
        add(&conn, "http", "x", &json!(null), Some(2)).unwrap();
        assert_eq!(titles(&conn, Some("dns")), ["4", "3"]);
        assert_eq!(
            stats(&conn).unwrap(),
            [("dns".into(), 2), ("http".into(), 1)]
        );
    }

    #[test]
    fn delete_and_clear() {
        let conn = db();
        let id = add(&conn, "dns", "a", &json!(null), None).unwrap();
        add(&conn, "dns", "b", &json!(null), None).unwrap();
        add(&conn, "http", "c", &json!(null), None).unwrap();
        delete(&conn, id).unwrap();
        assert_eq!(titles(&conn, Some("dns")), ["b"]);
        assert_eq!(clear(&conn, Some("dns")).unwrap(), 1);
        assert_eq!(titles(&conn, None), ["c"]);
        assert_eq!(clear(&conn, None).unwrap(), 1);
    }

    #[test]
    fn a_payload_that_is_not_json_reads_as_null() {
        let conn = db();
        conn.execute(
            "INSERT INTO history(kind, title, payload, created_at) VALUES ('dns', 'a', 'oops', 0)",
            [],
        )
        .unwrap();
        assert_eq!(list(&conn, None, None).unwrap()[0].payload, json!(null));
    }
}
