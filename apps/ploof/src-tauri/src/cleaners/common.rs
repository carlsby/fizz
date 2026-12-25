//! Helpers the cleaners share.

use super::Finding;
use crate::quarantine::size_of;
use std::fs;
use std::path::Path;

/// Everything directly inside `root`, as findings with `root` as the scanned folder. The folder
/// itself stays. A missing folder has nothing to find.
pub fn children(root: &Path) -> std::io::Result<Vec<Finding>> {
    children_where(root, |_| true)
}

/// The entries directly inside `root` whose file name passes `keep`.
pub fn children_where(root: &Path, keep: impl Fn(&str) -> bool) -> std::io::Result<Vec<Finding>> {
    let entries = match fs::read_dir(root) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e),
    };
    let mut found = Vec::new();
    for entry in entries.flatten() {
        let name = entry.file_name();
        if !keep(&name.to_string_lossy()) {
            continue;
        }
        let path = entry.path();
        found.push(Finding {
            bytes: size_of(&path),
            path,
            scan_root: root.to_path_buf(),
            ..Finding::default()
        });
    }
    Ok(found)
}

/// The sub-folders directly inside `root`. A missing folder has none.
pub fn sub_folders(root: &Path) -> Vec<std::path::PathBuf> {
    let Ok(entries) = fs::read_dir(root) else {
        return Vec::new();
    };
    entries
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
        .map(|e| e.path())
        .collect()
}

#[cfg(test)]
pub mod testing {
    use std::fs;
    use std::path::{Path, PathBuf};

    /// Writes `bytes` bytes to `root/relative`, creating the folders above it.
    pub fn file(root: &Path, relative: &str, bytes: usize) -> PathBuf {
        let path = root.join(relative.replace('/', "\\"));
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, vec![b'x'; bytes]).unwrap();
        path
    }

    /// The findings' paths relative to `root`, with forward slashes, sorted.
    pub fn relative(root: &Path, findings: &[super::Finding]) -> Vec<String> {
        let mut paths: Vec<String> = findings
            .iter()
            .map(|f| {
                f.path
                    .strip_prefix(root)
                    .unwrap()
                    .to_string_lossy()
                    .replace('\\', "/")
            })
            .collect();
        paths.sort();
        paths
    }
}
