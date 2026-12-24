//! Noot used to be called Noot Next, with the identifier se.carlsby.noot.next. On the first start
//! after the rename, its data is copied to Noot's own folders. The old data folder is renamed
//! se.carlsby.noot.next.old and is never deleted.

use rusqlite::{Connection, OpenFlags};
use std::ffi::OsString;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

/// The identifier Noot had as Noot Next.
pub const OLD_IDENTIFIER: &str = "se.carlsby.noot.next";
pub const DATABASE: &str = "noot.sqlite3";
/// Where WebView2 keeps localStorage, which holds the theme, text size and language.
const LOCAL_STORAGE: [&str; 3] = ["EBWebView", "Default", "Local Storage"];

#[derive(Debug, PartialEq, Eq)]
pub enum Outcome {
    /// There is no old database.
    NothingToMove,
    /// The old data was copied, and the old folder renamed.
    Moved,
    /// Both folders have a database. Nothing is touched.
    BothExist,
}

/// Copies the old data folder to the new one when only the old one has a database. The copy is
/// opened and checked before the old folder is renamed. If anything fails, the files copied so
/// far are removed again and the old folder is left as it is.
pub fn move_data(old: &Path, new: &Path) -> io::Result<Outcome> {
    if !old.join(DATABASE).is_file() {
        return Ok(Outcome::NothingToMove);
    }
    if new.join(DATABASE).exists() {
        eprintln!(
            "Noot: both {} and {} have a database. Nothing was moved.",
            old.display(),
            new.display()
        );
        return Ok(Outcome::BothExist);
    }
    let mut copied = Vec::new();
    let result = copy_dir(old, new, &mut copied).and_then(|()| check(&new.join(DATABASE)));
    if let Err(error) = result {
        for path in copied.iter().rev() {
            let _ = fs::remove_file(path);
        }
        return Err(error);
    }
    let mut kept = OsString::from(old.as_os_str());
    kept.push(".old");
    if let Err(error) = fs::rename(old, &kept) {
        // The copy is fine, so Noot starts anyway. Next time both folders have a database, and
        // nothing more is moved.
        eprintln!("Noot: could not rename {}: {error}", old.display());
    }
    Ok(Outcome::Moved)
}

/// Copies the old WebView2 localStorage, so the settings come along, unless the new folder
/// already has one. Returns whether anything was copied.
pub fn copy_settings(old_local: &Path, new_local: &Path) -> io::Result<bool> {
    let from: PathBuf = LOCAL_STORAGE
        .iter()
        .fold(old_local.to_path_buf(), |p, s| p.join(s));
    let to: PathBuf = LOCAL_STORAGE
        .iter()
        .fold(new_local.to_path_buf(), |p, s| p.join(s));
    if !from.is_dir() || to.exists() {
        return Ok(false);
    }
    copy_dir(&from, &to, &mut Vec::new())?;
    Ok(true)
}

/// Copies every file in from to to, folders included. Files that already exist are kept.
fn copy_dir(from: &Path, to: &Path, copied: &mut Vec<PathBuf>) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_dir(&entry.path(), &target, copied)?;
        } else if !target.exists() {
            fs::copy(entry.path(), &target)?;
            copied.push(target);
        }
    }
    Ok(())
}

/// Opens the copied database and runs SQLite's own check on it.
fn check(database: &Path) -> io::Result<()> {
    let fail = |e: rusqlite::Error| io::Error::other(e.to_string());
    let connection =
        Connection::open_with_flags(database, OpenFlags::SQLITE_OPEN_READ_WRITE).map_err(fail)?;
    let result: String = connection
        .query_row("PRAGMA quick_check", [], |row| row.get(0))
        .map_err(fail)?;
    if result == "ok" {
        Ok(())
    } else {
        Err(io::Error::other(format!(
            "The copied database is damaged: {result}"
        )))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// An empty folder of its own for each test, removed when it goes out of scope.
    struct Scratch(PathBuf);
    impl Scratch {
        fn new(name: &str) -> Self {
            let path =
                std::env::temp_dir().join(format!("noot-migrate-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&path);
            fs::create_dir_all(&path).unwrap();
            Scratch(path)
        }
        fn old(&self) -> PathBuf {
            self.0.join(OLD_IDENTIFIER)
        }
        fn new_dir(&self) -> PathBuf {
            self.0.join("se.carlsby.noot")
        }
    }
    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn database_with_note(dir: &Path, title: &str) {
        fs::create_dir_all(dir).unwrap();
        let connection = Connection::open(dir.join(DATABASE)).unwrap();
        connection
            .execute_batch("CREATE TABLE notes (title TEXT)")
            .unwrap();
        connection
            .execute("INSERT INTO notes VALUES (?1)", [title])
            .unwrap();
    }

    fn title_in(dir: &Path) -> String {
        Connection::open(dir.join(DATABASE))
            .unwrap()
            .query_row("SELECT title FROM notes", [], |row| row.get(0))
            .unwrap()
    }

    #[test]
    fn nothing_happens_without_old_data() {
        let scratch = Scratch::new("none");
        assert_eq!(
            move_data(&scratch.old(), &scratch.new_dir()).unwrap(),
            Outcome::NothingToMove
        );
        assert!(!scratch.new_dir().exists());
    }

    #[test]
    fn old_data_is_copied_and_the_old_folder_kept() {
        let scratch = Scratch::new("old");
        database_with_note(&scratch.old(), "Inköpslista");
        fs::write(scratch.old().join("other.txt"), "kept").unwrap();
        assert_eq!(
            move_data(&scratch.old(), &scratch.new_dir()).unwrap(),
            Outcome::Moved
        );
        assert_eq!(title_in(&scratch.new_dir()), "Inköpslista");
        assert_eq!(
            fs::read_to_string(scratch.new_dir().join("other.txt")).unwrap(),
            "kept"
        );
        assert!(!scratch.old().exists());
        let kept = scratch.0.join(format!("{OLD_IDENTIFIER}.old"));
        assert_eq!(title_in(&kept), "Inköpslista");
    }

    #[test]
    fn nothing_is_touched_when_both_have_data() {
        let scratch = Scratch::new("both");
        database_with_note(&scratch.old(), "Gammal");
        database_with_note(&scratch.new_dir(), "Ny");
        assert_eq!(
            move_data(&scratch.old(), &scratch.new_dir()).unwrap(),
            Outcome::BothExist
        );
        assert_eq!(title_in(&scratch.old()), "Gammal");
        assert_eq!(title_in(&scratch.new_dir()), "Ny");
    }

    #[test]
    fn a_damaged_copy_is_removed_and_the_old_data_left() {
        let scratch = Scratch::new("damaged");
        fs::create_dir_all(scratch.old()).unwrap();
        fs::write(scratch.old().join(DATABASE), "not a database").unwrap();
        assert!(move_data(&scratch.old(), &scratch.new_dir()).is_err());
        assert!(!scratch.new_dir().join(DATABASE).exists());
        assert!(scratch.old().join(DATABASE).exists());
    }

    #[test]
    fn settings_are_copied_once() {
        let scratch = Scratch::new("settings");
        let old_storage = scratch
            .old()
            .join("EBWebView/Default/Local Storage/leveldb");
        fs::create_dir_all(&old_storage).unwrap();
        fs::write(old_storage.join("CURRENT"), "MANIFEST-000001").unwrap();
        assert!(copy_settings(&scratch.old(), &scratch.new_dir()).unwrap());
        let copied = scratch
            .new_dir()
            .join("EBWebView/Default/Local Storage/leveldb/CURRENT");
        assert_eq!(fs::read_to_string(&copied).unwrap(), "MANIFEST-000001");
        assert!(!copy_settings(&scratch.old(), &scratch.new_dir()).unwrap());
    }
}
