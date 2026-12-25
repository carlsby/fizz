//! The one place where Ploof moves and removes files.
//!
//! A clean checks every path with [`Protector`], then moves it into a quarantine folder on the same
//! drive, or removes it straight away for categories that skip quarantine. Every path is logged in
//! the database, also the ones that were skipped. Nothing frees space until the quarantine is
//! emptied.

use crate::cleaners::Finding;
use crate::protect::{Protector, QUARANTINE_FOLDER, Refusal};
use fizz_core::store::now_ms;
use rusqlite::{Connection, OptionalExtension, params};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("Database error: {0}")]
    Db(#[from] rusqlite::Error),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("This item is no longer in quarantine.")]
    NotInQuarantine,
    #[error("Something already exists where the item was: {0}")]
    OriginalExists(PathBuf),
}

pub type Result<T> = std::result::Result<T, Error>;

/// What to clean.
pub struct Request<'a> {
    /// The cleaner's id, kept in the log.
    pub category: &'a str,
    /// What the cleaner found. Each path must be inside the folder it was found in.
    pub items: &'a [Finding],
    /// Remove the paths straight away instead of moving them to quarantine.
    pub skip_quarantine: bool,
    /// Called before each item and once at the end with how many of the found bytes have been
    /// handled and how many there are in all.
    pub progress: Option<&'a dyn Fn(u64, u64)>,
}

/// What a clean did.
#[derive(Debug, Default, PartialEq)]
pub struct Outcome {
    pub clean_id: i64,
    /// Paths moved to quarantine or removed.
    pub done: usize,
    /// Bytes moved to quarantine or removed.
    pub bytes: u64,
    /// Paths that were left alone, with the reason.
    pub skipped: Vec<(PathBuf, String)>,
}

/// Which quarantined items to empty.
pub enum Selection {
    All,
    Clean(i64),
    Items(Vec<i64>),
}

/// How long quarantined items are kept.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Keep {
    Immediately,
    Days(u32),
    /// Until the quarantine is larger than this many bytes; then the oldest items go first.
    UpTo(u64),
}

/// The quarantine folder for a path: `.ploof-quarantine` at the root of its drive.
pub fn drive_folder(path: &Path) -> PathBuf {
    path.ancestors()
        .last()
        .unwrap_or(path)
        .join(QUARANTINE_FOLDER)
}

/// Cleans the paths in `request`. `folder_for` gives the quarantine folder for a path; Ploof uses
/// [`drive_folder`].
pub fn clean(
    conn: &Connection,
    protector: &Protector,
    folder_for: &dyn Fn(&Path) -> PathBuf,
    request: &Request,
) -> Result<Outcome> {
    conn.execute(
        "INSERT INTO cleans(category, started_at) VALUES (?1, ?2)",
        params![request.category, now_ms()],
    )?;
    let clean_id = conn.last_insert_rowid();
    let mut outcome = Outcome {
        clean_id,
        ..Outcome::default()
    };

    let total: u64 = request.items.iter().map(|f| f.bytes).sum();
    let mut handled = 0;
    let report = |handled| {
        if let Some(progress) = request.progress {
            progress(handled, total);
        }
    };

    let run = Run {
        conn,
        protector,
        folder_for,
        skip_quarantine: request.skip_quarantine,
        clean_id,
    };
    for finding in request.items {
        report(handled);
        handled += finding.bytes;
        // A companion, such as the recycle bin's record of a deleted file, goes only with its item.
        if run.one(&finding.path, &finding.scan_root, true, &mut outcome)? {
            for companion in &finding.companions {
                run.one(companion, &finding.scan_root, false, &mut outcome)?;
            }
        }
    }
    report(total);
    Ok(outcome)
}

/// What one clean needs to clean each path.
struct Run<'a> {
    conn: &'a Connection,
    protector: &'a Protector,
    folder_for: &'a dyn Fn(&Path) -> PathBuf,
    skip_quarantine: bool,
    clean_id: i64,
}

impl Run<'_> {
    /// Cleans one path and returns whether it is gone from where it was. `counts` says whether it
    /// adds to the number of items done.
    fn one(
        &self,
        path: &Path,
        scan_root: &Path,
        counts: bool,
        outcome: &mut Outcome,
    ) -> Result<bool> {
        let (conn, clean_id) = (self.conn, self.clean_id);
        let resolved = match self.protector.check(path, scan_root) {
            Ok(resolved) => resolved,
            Err(refusal) => {
                let reason = refusal_reason(&refusal);
                log(conn, clean_id, path, None, 0, "skipped", Some(reason))?;
                outcome.skipped.push((path.to_path_buf(), reason.into()));
                return Ok(false);
            }
        };
        let bytes = size_of(&resolved);
        if self.skip_quarantine {
            return match remove(&resolved) {
                Ok(()) => {
                    log(conn, clean_id, &resolved, None, bytes, "deleted", None)?;
                    outcome.done += usize::from(counts);
                    outcome.bytes += bytes;
                    Ok(true)
                }
                Err(e) => {
                    // A folder may be partly removed when some files in it are in use.
                    let left = if resolved.exists() {
                        size_of(&resolved)
                    } else {
                        0
                    };
                    let freed = bytes.saturating_sub(left);
                    let reason = io_reason(&e);
                    let state = if freed > 0 { "deleted" } else { "skipped" };
                    log(conn, clean_id, &resolved, None, freed, state, Some(reason))?;
                    outcome.bytes += freed;
                    outcome.skipped.push((resolved, reason.into()));
                    Ok(false)
                }
            };
        }

        let id = log(conn, clean_id, &resolved, None, bytes, "moving", None)?;
        let target = (self.folder_for)(&resolved)
            .join(clean_id.to_string())
            .join(id.to_string());
        let moved = target
            .parent()
            .map_or(Ok(()), fs::create_dir_all)
            .and_then(|()| fs::rename(&resolved, &target));
        match moved {
            Ok(()) => {
                set_state(conn, id, "quarantined", Some(&target), None)?;
                outcome.done += usize::from(counts);
                outcome.bytes += bytes;
                Ok(true)
            }
            Err(e) => {
                let reason = io_reason(&e);
                set_state(conn, id, "skipped", None, Some(reason))?;
                outcome.skipped.push((resolved, reason.into()));
                Ok(false)
            }
        }
    }
}

/// Moves a quarantined item back to where it was.
pub fn restore(conn: &Connection, item_id: i64) -> Result<()> {
    let (original, quarantined) = quarantined_item(conn, item_id)?;
    if fs::symlink_metadata(&original).is_ok() {
        return Err(Error::OriginalExists(original));
    }
    if let Some(parent) = original.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::rename(&quarantined, &original)?;
    set_state(conn, item_id, "restored", None, None)?;
    Ok(())
}

/// Removes quarantined items for good and returns the bytes freed. An item that cannot be removed,
/// for example because it is in use, stays in quarantine.
pub fn empty(conn: &Connection, selection: &Selection) -> Result<u64> {
    Ok(empty_with(conn, selection, None)?.freed)
}

/// What emptying the quarantine did.
#[derive(Debug, Default, PartialEq)]
pub struct Emptied {
    pub freed: u64,
    /// Items that stay in quarantine, by their original path, with a reason code.
    pub left: Vec<(PathBuf, String)>,
}

/// Like [`empty`], and calls `progress` before each item and once at the end with how many of the
/// bytes have been handled and how many there are in all.
pub fn empty_with(
    conn: &Connection,
    selection: &Selection,
    progress: Option<&dyn Fn(u64, u64)>,
) -> Result<Emptied> {
    let ids: Vec<i64> = match selection {
        Selection::All => ids_where(conn, "1 = 1", params![])?,
        Selection::Clean(clean_id) => ids_where(conn, "clean_id = ?1", params![clean_id])?,
        Selection::Items(ids) => ids.clone(),
    };
    let mut items = Vec::new();
    for id in ids {
        let Ok((original, quarantined)) = quarantined_item(conn, id) else {
            continue;
        };
        let bytes: u64 =
            conn.query_row("SELECT bytes FROM clean_items WHERE id = ?1", [id], |r| {
                r.get(0)
            })?;
        items.push((id, original, quarantined, bytes));
    }
    let total: u64 = items.iter().map(|i| i.3).sum();
    let report = |done| {
        if let Some(progress) = progress {
            progress(done, total);
        }
    };
    let mut handled = 0;
    let mut emptied = Emptied::default();
    for (id, original, quarantined, bytes) in items {
        report(handled);
        handled += bytes;
        match remove(&quarantined) {
            Err(e) if fs::symlink_metadata(&quarantined).is_ok() => {
                emptied.left.push((original, io_reason(&e).to_string()));
            }
            _ => {
                set_state(conn, id, "emptied", None, None)?;
                emptied.freed += bytes;
                // Remove the clean's folder once it is empty.
                if let Some(folder) = quarantined.parent() {
                    let _ = fs::remove_dir(folder);
                }
            }
        }
    }
    report(total);
    Ok(emptied)
}

/// Empties the items that `keep` says have expired, and returns the bytes freed.
pub fn expire(conn: &Connection, keep: Keep, now: i64) -> Result<u64> {
    match keep {
        Keep::Immediately => empty(conn, &Selection::All),
        Keep::Days(days) => {
            let before = now - i64::from(days) * 24 * 60 * 60 * 1000;
            let ids = ids_where(conn, "changed_at < ?1", params![before])?;
            empty(conn, &Selection::Items(ids))
        }
        Keep::UpTo(limit) => {
            let mut total = size(conn)?;
            let mut oldest_first = conn.prepare(
                "SELECT id, bytes FROM clean_items WHERE state = 'quarantined' ORDER BY changed_at, id",
            )?;
            let rows: Vec<(i64, u64)> = oldest_first
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<std::result::Result<_, _>>()?;
            let mut ids = Vec::new();
            for (id, bytes) in rows {
                if total <= limit {
                    break;
                }
                ids.push(id);
                total = total.saturating_sub(bytes);
            }
            empty(conn, &Selection::Items(ids))
        }
    }
}

/// The bytes in quarantine.
pub fn size(conn: &Connection) -> Result<u64> {
    Ok(conn.query_row(
        "SELECT COALESCE(SUM(bytes), 0) FROM clean_items WHERE state = 'quarantined'",
        [],
        |r| r.get(0),
    )?)
}

/// One clean in the log, with its items.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanRecord {
    pub id: i64,
    pub category: String,
    pub started_at: i64,
    pub items: Vec<ItemRecord>,
}

/// One path in a clean.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemRecord {
    pub id: i64,
    pub original_path: String,
    pub bytes: u64,
    /// quarantined, restored, emptied, deleted or skipped
    pub state: String,
    pub reason: Option<String>,
    pub changed_at: i64,
}

/// The newest cleans, newest first, with their items.
pub fn cleans(conn: &Connection, limit: u32) -> Result<Vec<CleanRecord>> {
    let mut stmt =
        conn.prepare("SELECT id, category, started_at FROM cleans ORDER BY id DESC LIMIT ?1")?;
    let mut cleans: Vec<CleanRecord> = stmt
        .query_map([limit], |r| {
            Ok(CleanRecord {
                id: r.get(0)?,
                category: r.get(1)?,
                started_at: r.get(2)?,
                items: Vec::new(),
            })
        })?
        .collect::<std::result::Result<_, _>>()?;
    let mut items = conn.prepare(
        "SELECT id, original_path, bytes, state, reason, changed_at FROM clean_items
         WHERE clean_id = ?1 ORDER BY bytes DESC, id",
    )?;
    for clean in &mut cleans {
        clean.items = items
            .query_map([clean.id], |r| {
                Ok(ItemRecord {
                    id: r.get(0)?,
                    original_path: r.get(1)?,
                    bytes: r.get(2)?,
                    state: r.get(3)?,
                    reason: r.get(4)?,
                    changed_at: r.get(5)?,
                })
            })?
            .collect::<std::result::Result<_, _>>()?;
    }
    Ok(cleans)
}

/// The size of a file, or of a folder and everything in it. Links are counted as links, not as
/// what they point to.
pub fn size_of(path: &Path) -> u64 {
    let Ok(meta) = fs::symlink_metadata(path) else {
        return 0;
    };
    if meta.file_type().is_symlink() {
        0
    } else if meta.is_dir() {
        fs::read_dir(path)
            .map(|entries| entries.flatten().map(|e| size_of(&e.path())).sum())
            .unwrap_or(0)
    } else {
        meta.len()
    }
}

/// Removes a file, a link or a folder and everything in it. Links and junctions are removed
/// themselves; what they point to is never touched.
fn remove(path: &Path) -> std::io::Result<()> {
    let meta = fs::symlink_metadata(path)?;
    if meta.file_type().is_symlink() {
        fs::remove_file(path).or_else(|_| fs::remove_dir(path))
    } else if meta.is_dir() {
        fs::remove_dir_all(path)
    } else {
        fs::remove_file(path)
    }
}

fn refusal_reason(refusal: &Refusal) -> &'static str {
    match refusal {
        Refusal::Missing => "missing",
        Refusal::OutsideScanRoot => "outside",
        Refusal::Protected(_) => "protected",
        Refusal::MustStay(_) => "must-stay",
        Refusal::Quarantine => "quarantine",
    }
}

fn io_reason(error: &std::io::Error) -> &'static str {
    // ERROR_SHARING_VIOLATION and ERROR_LOCK_VIOLATION: another program has the file open.
    match error.raw_os_error() {
        Some(32 | 33) => "in-use",
        _ if error.kind() == std::io::ErrorKind::PermissionDenied => "denied",
        _ => "error",
    }
}

fn log(
    conn: &Connection,
    clean_id: i64,
    original: &Path,
    quarantined: Option<&Path>,
    bytes: u64,
    state: &str,
    reason: Option<&str>,
) -> Result<i64> {
    conn.execute(
        "INSERT INTO clean_items(clean_id, original_path, quarantine_path, bytes, state, reason, changed_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            clean_id,
            original.to_string_lossy(),
            quarantined.map(|p| p.to_string_lossy().into_owned()),
            bytes,
            state,
            reason,
            now_ms()
        ],
    )?;
    Ok(conn.last_insert_rowid())
}

fn set_state(
    conn: &Connection,
    id: i64,
    state: &str,
    quarantined: Option<&Path>,
    reason: Option<&str>,
) -> Result<()> {
    conn.execute(
        "UPDATE clean_items SET state = ?2, quarantine_path = COALESCE(?3, quarantine_path),
         reason = ?4, changed_at = ?5 WHERE id = ?1",
        params![
            id,
            state,
            quarantined.map(|p| p.to_string_lossy().into_owned()),
            reason,
            now_ms()
        ],
    )?;
    Ok(())
}

fn quarantined_item(conn: &Connection, id: i64) -> Result<(PathBuf, PathBuf)> {
    conn.query_row(
        "SELECT original_path, quarantine_path FROM clean_items WHERE id = ?1 AND state = 'quarantined'",
        [id],
        |r| Ok((PathBuf::from(r.get::<_, String>(0)?), PathBuf::from(r.get::<_, String>(1)?))),
    )
    .optional()?
    .ok_or(Error::NotInQuarantine)
}

fn ids_where(
    conn: &Connection,
    condition: &str,
    args: &[&dyn rusqlite::ToSql],
) -> Result<Vec<i64>> {
    let sql = format!(
        "SELECT id FROM clean_items WHERE state = 'quarantined' AND {condition} ORDER BY id"
    );
    let mut stmt = conn.prepare(&sql)?;
    let ids = stmt
        .query_map(args, |r| r.get(0))?
        .collect::<std::result::Result<_, _>>()?;
    Ok(ids)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::protect::Rules;
    use std::os::windows::fs::OpenOptionsExt;
    use tempfile::TempDir;

    /// A temporary folder with `scan/` (what a cleaner scanned), `outside/` and `q/`, which stands in
    /// for the drive's quarantine folder.
    struct Setup {
        dir: TempDir,
        conn: Connection,
        protector: Protector,
    }

    impl Setup {
        fn new() -> Setup {
            let dir = tempfile::tempdir().unwrap();
            for folder in ["scan/cache/sub", "outside", "q"] {
                fs::create_dir_all(dir.path().join(folder)).unwrap();
            }
            fs::write(dir.path().join("scan/a.tmp"), "aaaa").unwrap();
            fs::write(dir.path().join("scan/cache/b.bin"), "bb").unwrap();
            fs::write(dir.path().join("scan/cache/sub/c.bin"), "c").unwrap();
            fs::write(dir.path().join("outside/keep.txt"), "keep").unwrap();
            Setup {
                dir,
                conn: crate::db::in_memory(),
                protector: Protector::new(&Rules::default()),
            }
        }

        fn path(&self, relative: &str) -> PathBuf {
            self.dir.path().join(relative.replace('/', "\\"))
        }

        fn clean(&self, relative: &[&str], skip_quarantine: bool) -> Outcome {
            let scan_root = self.path("scan");
            let items: Vec<Finding> = relative
                .iter()
                .map(|p| Finding {
                    path: self.path(p),
                    scan_root: scan_root.clone(),
                    ..Finding::default()
                })
                .collect();
            let q = self.path("q");
            clean(
                &self.conn,
                &self.protector,
                &move |_| q.clone(),
                &Request {
                    category: "test",
                    items: &items,
                    skip_quarantine,
                    progress: None,
                },
            )
            .unwrap()
        }

        fn items(&self, state: &str) -> Vec<i64> {
            ids_any(&self.conn, state)
        }
    }

    fn ids_any(conn: &Connection, state: &str) -> Vec<i64> {
        let mut stmt = conn
            .prepare("SELECT id FROM clean_items WHERE state = ?1 ORDER BY id")
            .unwrap();
        stmt.query_map([state], |r| r.get(0))
            .unwrap()
            .map(|r| r.unwrap())
            .collect()
    }

    fn junction(link: &Path, target: &Path) {
        let status = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(link)
            .arg(target)
            .stdout(std::process::Stdio::null())
            .status()
            .unwrap();
        assert!(status.success());
    }

    #[test]
    fn moves_files_and_folders_into_quarantine_and_logs_them() {
        let s = Setup::new();
        let outcome = s.clean(&["scan/a.tmp", "scan/cache"], false);
        assert_eq!(outcome.done, 2);
        assert_eq!(outcome.bytes, 4 + 2 + 1);
        assert!(outcome.skipped.is_empty());
        assert!(!s.path("scan/a.tmp").exists());
        assert!(!s.path("scan/cache").exists());
        assert_eq!(size(&s.conn).unwrap(), 7);
        // The quarantined folder keeps its contents.
        let folder = s.path(&format!("q/{}", outcome.clean_id));
        assert_eq!(size_of(&folder), 7);
        let logged: Vec<(String, u64)> = s
            .conn
            .prepare("SELECT original_path, bytes FROM clean_items ORDER BY id")
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap()
            .map(|r| r.unwrap())
            .collect();
        assert!(logged[0].0.ends_with("a.tmp") && logged[0].1 == 4);
        assert!(logged[1].0.ends_with("cache") && logged[1].1 == 3);
    }

    #[test]
    fn skips_and_logs_what_the_protector_refuses() {
        let s = Setup::new();
        let outcome = s.clean(
            &["outside/keep.txt", "scan/missing.tmp", "scan/a.tmp"],
            false,
        );
        assert_eq!(outcome.done, 1);
        let reasons: Vec<&str> = outcome.skipped.iter().map(|(_, r)| r.as_str()).collect();
        assert_eq!(reasons, ["outside", "missing"]);
        assert!(s.path("outside/keep.txt").exists());
        assert_eq!(s.items("skipped").len(), 2);
    }

    #[test]
    fn skips_a_file_that_is_in_use() {
        let s = Setup::new();
        let _open = fs::OpenOptions::new()
            .read(true)
            .share_mode(0)
            .open(s.path("scan/a.tmp"))
            .unwrap();
        let outcome = s.clean(&["scan/a.tmp"], false);
        assert_eq!(outcome.done, 0);
        assert_eq!(outcome.skipped[0].1, "in-use");
        assert!(s.path("scan/a.tmp").exists());
        assert_eq!(size(&s.conn).unwrap(), 0);
    }

    #[test]
    fn restores_an_item_to_where_it_was() {
        let s = Setup::new();
        s.clean(&["scan/cache"], false);
        let id = s.items("quarantined")[0];
        restore(&s.conn, id).unwrap();
        assert_eq!(
            fs::read_to_string(s.path("scan/cache/sub/c.bin")).unwrap(),
            "c"
        );
        assert_eq!(size(&s.conn).unwrap(), 0);
        assert!(matches!(restore(&s.conn, id), Err(Error::NotInQuarantine)));
    }

    #[test]
    fn does_not_restore_over_something_new() {
        let s = Setup::new();
        s.clean(&["scan/a.tmp"], false);
        fs::write(s.path("scan/a.tmp"), "new").unwrap();
        let id = s.items("quarantined")[0];
        assert!(matches!(
            restore(&s.conn, id),
            Err(Error::OriginalExists(_))
        ));
        assert_eq!(fs::read_to_string(s.path("scan/a.tmp")).unwrap(), "new");
        assert_eq!(s.items("quarantined"), [id]);
    }

    #[test]
    fn empties_everything_one_clean_or_single_items() {
        let s = Setup::new();
        let first = s.clean(&["scan/a.tmp"], false);
        let second = s.clean(&["scan/cache/b.bin", "scan/cache/sub"], false);
        let items = s.items("quarantined");

        assert_eq!(
            empty(&s.conn, &Selection::Items(vec![items[1]])).unwrap(),
            2
        );
        assert_eq!(size(&s.conn).unwrap(), 4 + 1);
        assert_eq!(
            empty(&s.conn, &Selection::Clean(first.clean_id)).unwrap(),
            4
        );
        assert!(!s.path(&format!("q/{}", first.clean_id)).exists());
        assert_eq!(empty(&s.conn, &Selection::All).unwrap(), 1);
        assert!(!s.path(&format!("q/{}", second.clean_id)).exists());
        assert_eq!(size(&s.conn).unwrap(), 0);
        // The log keeps every item.
        assert_eq!(s.items("emptied").len(), 3);
    }

    #[test]
    fn reports_progress_and_keeps_what_is_in_use() {
        use std::os::windows::fs::OpenOptionsExt;
        let s = Setup::new();
        s.clean(&["scan/a.tmp", "scan/cache/b.bin"], false);
        let quarantined: Vec<PathBuf> = s
            .items("quarantined")
            .iter()
            .map(|&id| quarantined_item(&s.conn, id).unwrap().1)
            .collect();
        // Opened without sharing, as a running program might, so it cannot be removed.
        let lock = fs::OpenOptions::new()
            .read(true)
            .share_mode(0)
            .open(&quarantined[0])
            .unwrap();

        let reports = std::cell::RefCell::new(Vec::new());
        let emptied = empty_with(
            &s.conn,
            &Selection::All,
            Some(&|done, total| reports.borrow_mut().push((done, total))),
        )
        .unwrap();
        drop(lock);

        assert_eq!(emptied.freed, 2);
        assert_eq!(emptied.left.len(), 1);
        assert!(emptied.left[0].0.ends_with(r"scan\a.tmp"));
        assert_eq!(emptied.left[0].1, "in-use");
        assert_eq!(s.items("quarantined").len(), 1);
        assert_eq!(*reports.borrow(), [(0, 6), (4, 6), (6, 6)]);
    }

    #[test]
    fn skipping_quarantine_removes_straight_away() {
        let s = Setup::new();
        let outcome = s.clean(&["scan/cache"], true);
        assert_eq!((outcome.done, outcome.bytes), (1, 3));
        assert!(!s.path("scan/cache").exists());
        assert_eq!(fs::read_dir(s.path("q")).unwrap().count(), 0);
        assert_eq!(s.items("deleted").len(), 1);
    }

    #[test]
    fn a_junction_is_moved_and_emptied_as_a_link_and_its_target_is_kept() {
        let s = Setup::new();
        junction(&s.path("scan/link"), &s.path("outside"));
        let outcome = s.clean(&["scan/link"], false);
        assert_eq!((outcome.done, outcome.bytes), (1, 0));
        assert_eq!(
            fs::read_to_string(s.path("outside/keep.txt")).unwrap(),
            "keep"
        );
        empty(&s.conn, &Selection::All).unwrap();
        assert_eq!(
            fs::read_to_string(s.path("outside/keep.txt")).unwrap(),
            "keep"
        );

        junction(&s.path("scan/link2"), &s.path("outside"));
        s.clean(&["scan/link2"], true);
        assert!(!s.path("scan/link2").exists());
        assert_eq!(
            fs::read_to_string(s.path("outside/keep.txt")).unwrap(),
            "keep"
        );
    }

    #[test]
    fn a_folder_with_a_junction_inside_is_emptied_without_following_it() {
        let s = Setup::new();
        junction(&s.path("scan/cache/link"), &s.path("outside"));
        assert_eq!(size_of(&s.path("scan/cache")), 3);
        s.clean(&["scan/cache"], false);
        empty(&s.conn, &Selection::All).unwrap();
        assert_eq!(
            fs::read_to_string(s.path("outside/keep.txt")).unwrap(),
            "keep"
        );
    }

    #[test]
    fn expires_items_by_age() {
        let s = Setup::new();
        s.clean(&["scan/a.tmp", "scan/cache"], false);
        let items = s.items("quarantined");
        let day = 24 * 60 * 60 * 1000;
        let now = now_ms();
        s.conn
            .execute(
                "UPDATE clean_items SET changed_at = ?1 WHERE id = ?2",
                params![now - 8 * day, items[0]],
            )
            .unwrap();
        assert_eq!(expire(&s.conn, Keep::Days(30), now).unwrap(), 0);
        assert_eq!(expire(&s.conn, Keep::Days(7), now).unwrap(), 4);
        assert_eq!(s.items("quarantined"), [items[1]]);
        assert_eq!(expire(&s.conn, Keep::Immediately, now).unwrap(), 3);
    }

    #[test]
    fn expires_the_oldest_items_above_a_size() {
        let s = Setup::new();
        s.clean(&["scan/a.tmp"], false);
        s.clean(&["scan/cache/b.bin"], false);
        s.clean(&["scan/cache/sub/c.bin"], false);
        // 4 + 2 + 1 bytes; keeping 2 bytes empties the two oldest.
        assert_eq!(expire(&s.conn, Keep::UpTo(2), now_ms()).unwrap(), 6);
        assert_eq!(size(&s.conn).unwrap(), 1);
        assert_eq!(expire(&s.conn, Keep::UpTo(2), now_ms()).unwrap(), 0);
    }

    #[test]
    fn lists_cleans_newest_first_with_their_items() {
        let s = Setup::new();
        let first = s.clean(&["scan/a.tmp", "outside/keep.txt"], false);
        let second = s.clean(&["scan/cache"], true);
        let listed = cleans(&s.conn, 10).unwrap();
        assert_eq!(
            listed.iter().map(|c| c.id).collect::<Vec<_>>(),
            [second.clean_id, first.clean_id]
        );
        let states: Vec<&str> = listed[1].items.iter().map(|i| i.state.as_str()).collect();
        assert_eq!(states, ["quarantined", "skipped"]);
        assert_eq!(listed[1].items[1].reason.as_deref(), Some("outside"));
        assert_eq!(listed[0].items[0].state, "deleted");
        assert_eq!(cleans(&s.conn, 1).unwrap().len(), 1);
    }

    #[test]
    fn the_quarantine_folder_is_at_the_root_of_the_drive() {
        assert_eq!(
            drive_folder(Path::new(r"C:\Users\me\AppData\Local\Temp\x.tmp")),
            PathBuf::from(r"C:\.ploof-quarantine")
        );
        assert_eq!(
            drive_folder(Path::new(r"\\?\D:\games\cache")),
            PathBuf::from(r"\\?\D:\.ploof-quarantine")
        );
    }
}
