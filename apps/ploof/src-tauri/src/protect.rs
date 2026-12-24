//! Protected paths. Every path Ploof moves or removes is checked here first, so a cleaner that
//! finds too much can never make Ploof remove something it must not.
//!
//! A path is resolved before it is checked: links and junctions in the folders above it are
//! followed, so they cannot lead outside the scanned folder. A link or junction that is itself the
//! found path is not followed; it is moved as a link, and what it points to stays where it is.

use std::path::{Path, PathBuf};

/// The name of the quarantine folder at the root of each drive.
pub const QUARANTINE_FOLDER: &str = ".ploof-quarantine";

/// Why a path may not be moved or removed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Refusal {
    /// The path does not exist.
    Missing,
    /// The path is not inside the folder that was scanned, or it is that folder.
    OutsideScanRoot,
    /// The path is inside a protected folder.
    Protected(PathBuf),
    /// The path is a folder that must stay, or a folder above one, such as a drive root or the
    /// user profile.
    MustStay(PathBuf),
    /// The path is in a quarantine folder.
    Quarantine,
}

/// The folders on this computer that Ploof protects from the start.
#[derive(Debug, Clone, Default)]
pub struct Rules {
    /// Folders whose whole contents are off limits, such as `C:\Windows`.
    pub trees: Vec<PathBuf>,
    /// Folders that must stay although what is in them may be cleaned, such as the user profile.
    pub folders: Vec<PathBuf>,
    /// Folders inside a protected tree whose contents may still be cleaned, such as
    /// `C:\Windows\Temp`. The folder itself stays.
    pub allowed: Vec<PathBuf>,
}

impl Rules {
    /// The protected folders on this computer, read from the environment, plus Ploof's own data
    /// folder and the folders the user added.
    pub fn for_this_computer(data_dir: &Path, added: &[PathBuf]) -> Rules {
        let var = |name: &str| std::env::var_os(name).map(PathBuf::from);
        let mut rules = Rules::default();

        if let Some(windows) = var("SystemRoot") {
            for allowed in [
                "Temp",
                "SoftwareDistribution\\Download",
                "Minidump",
                "LiveKernelReports",
            ] {
                rules.allowed.push(windows.join(allowed));
            }
            rules.trees.push(windows);
        }
        for name in ["ProgramFiles", "ProgramFiles(x86)", "ProgramW6432"] {
            rules.trees.extend(var(name));
        }
        rules.trees.push(data_dir.to_path_buf());
        rules.trees.extend(added.iter().cloned());

        for name in ["ProgramData", "APPDATA", "LOCALAPPDATA", "PUBLIC"] {
            rules.folders.extend(var(name));
        }
        if let Some(profile) = var("USERPROFILE") {
            for folder in [
                "Desktop",
                "Documents",
                "Downloads",
                "Music",
                "Pictures",
                "Videos",
            ] {
                rules.folders.push(profile.join(folder));
            }
            rules.folders.push(profile);
        }
        rules
    }
}

/// Checks paths against the protected folders.
pub struct Protector {
    trees: Vec<Key>,
    folders: Vec<Key>,
    allowed: Vec<Key>,
}

impl Protector {
    /// Resolves the rules' folders. A folder that does not exist has nothing to protect and is left
    /// out.
    pub fn new(rules: &Rules) -> Protector {
        let resolve = |paths: &[PathBuf]| paths.iter().filter_map(|p| Key::resolve(p)).collect();
        Protector {
            trees: resolve(&rules.trees),
            folders: resolve(&rules.folders),
            allowed: resolve(&rules.allowed),
        }
    }

    /// Checks that `path` may be moved or removed when it was found by scanning `scan_root`.
    /// Returns the resolved path to act on.
    pub fn check(&self, path: &Path, scan_root: &Path) -> Result<PathBuf, Refusal> {
        std::fs::symlink_metadata(path).map_err(|_| Refusal::Missing)?;
        let (Some(parent), Some(name)) = (path.parent(), path.file_name()) else {
            return Err(Refusal::MustStay(path.to_path_buf()));
        };
        // Follow links in the folders above the path, but not the path itself.
        let parent = std::fs::canonicalize(parent).map_err(|_| Refusal::Missing)?;
        let resolved = parent.join(name);
        let key = Key::new(&resolved);

        let root = Key::resolve(scan_root).ok_or(Refusal::OutsideScanRoot)?;
        if !key.strictly_inside(&root) {
            return Err(Refusal::OutsideScanRoot);
        }
        if resolved
            .components()
            .any(|c| c.as_os_str().eq_ignore_ascii_case(QUARANTINE_FOLDER))
        {
            return Err(Refusal::Quarantine);
        }
        // A drive root, or anything above or equal to a folder that must stay.
        if resolved.parent().is_none_or(|p| p.parent().is_none()) {
            return Err(Refusal::MustStay(resolved));
        }
        if let Some(kept) = self
            .folders
            .iter()
            .chain(&self.trees)
            .find(|k| k.inside(&key))
        {
            return Err(Refusal::MustStay(kept.path.clone()));
        }
        if let Some(tree) = self.trees.iter().find(|t| key.inside(t)) {
            let allowed = self.allowed.iter().any(|a| key.strictly_inside(a));
            if !allowed {
                return Err(Refusal::Protected(tree.path.clone()));
            }
        }
        Ok(resolved)
    }
}

/// A resolved path with a lower-case form for comparing, since Windows paths ignore case.
#[derive(Debug, Clone)]
struct Key {
    path: PathBuf,
    lower: String,
}

impl Key {
    fn new(path: &Path) -> Key {
        let lower = path.to_string_lossy().trim_end_matches('\\').to_lowercase();
        Key {
            path: path.to_path_buf(),
            lower,
        }
    }

    fn resolve(path: &Path) -> Option<Key> {
        std::fs::canonicalize(path).ok().map(|p| Key::new(&p))
    }

    /// Whether this path is `other` or inside it.
    fn inside(&self, other: &Key) -> bool {
        self.lower == other.lower || self.strictly_inside(other)
    }

    /// Whether this path is inside `other`, not `other` itself.
    fn strictly_inside(&self, other: &Key) -> bool {
        self.lower.len() > other.lower.len()
            && self.lower.starts_with(&other.lower)
            && self.lower[other.lower.len()..].starts_with('\\')
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::TempDir;

    /// A temporary folder with `scan/` (the folder a cleaner scanned) and `outside/`.
    struct Tree {
        dir: TempDir,
    }

    impl Tree {
        fn new() -> Tree {
            let tree = Tree {
                dir: tempfile::tempdir().unwrap(),
            };
            fs::create_dir_all(tree.path("scan/cache")).unwrap();
            fs::create_dir_all(tree.path("outside")).unwrap();
            fs::write(tree.path("scan/cache/a.tmp"), "a").unwrap();
            fs::write(tree.path("outside/keep.txt"), "keep").unwrap();
            tree
        }

        fn path(&self, relative: &str) -> PathBuf {
            self.dir.path().join(relative.replace('/', "\\"))
        }

        fn scan(&self) -> PathBuf {
            self.path("scan")
        }
    }

    fn junction(link: &Path, target: &Path) {
        let status = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(link)
            .arg(target)
            .stdout(std::process::Stdio::null())
            .status()
            .unwrap();
        assert!(status.success(), "could not create a junction");
    }

    fn nothing_protected() -> Protector {
        Protector::new(&Rules::default())
    }

    #[test]
    fn allows_what_is_inside_the_scanned_folder() {
        let tree = Tree::new();
        let p = nothing_protected();
        let resolved = p
            .check(&tree.path("scan/cache/a.tmp"), &tree.scan())
            .unwrap();
        assert!(resolved.ends_with("a.tmp"));
        assert!(p.check(&tree.path("scan/cache"), &tree.scan()).is_ok());
    }

    #[test]
    fn refuses_the_scanned_folder_itself_and_anything_outside_it() {
        let tree = Tree::new();
        let p = nothing_protected();
        assert_eq!(
            p.check(&tree.scan(), &tree.scan()),
            Err(Refusal::OutsideScanRoot)
        );
        assert_eq!(
            p.check(&tree.path("outside/keep.txt"), &tree.scan()),
            Err(Refusal::OutsideScanRoot)
        );
        assert_eq!(
            p.check(&tree.path("scan/../outside/keep.txt"), &tree.scan()),
            Err(Refusal::OutsideScanRoot)
        );
    }

    #[test]
    fn refuses_a_missing_path() {
        let tree = Tree::new();
        assert_eq!(
            nothing_protected().check(&tree.path("scan/gone.tmp"), &tree.scan()),
            Err(Refusal::Missing)
        );
    }

    #[test]
    fn does_not_follow_a_junction_out_of_the_scanned_folder() {
        let tree = Tree::new();
        junction(&tree.path("scan/link"), &tree.path("outside"));
        let p = nothing_protected();
        // What the junction points to is outside the scanned folder.
        assert_eq!(
            p.check(&tree.path("scan/link/keep.txt"), &tree.scan()),
            Err(Refusal::OutsideScanRoot)
        );
        // The junction itself may go, as a link: the path to act on is the link, not its target.
        let resolved = p.check(&tree.path("scan/link"), &tree.scan()).unwrap();
        assert!(resolved.ends_with("link"));
        assert!(
            fs::symlink_metadata(&resolved)
                .unwrap()
                .file_type()
                .is_symlink()
        );
    }

    #[test]
    fn a_scanned_folder_reached_through_a_junction_is_resolved() {
        let tree = Tree::new();
        junction(&tree.path("alias"), &tree.path("scan"));
        let p = nothing_protected();
        assert!(
            p.check(&tree.path("alias/cache/a.tmp"), &tree.scan())
                .is_ok()
        );
        assert!(
            p.check(&tree.path("scan/cache/a.tmp"), &tree.path("alias"))
                .is_ok()
        );
    }

    #[test]
    fn protects_the_whole_of_a_protected_tree_except_allowed_folders() {
        let tree = Tree::new();
        fs::create_dir_all(tree.path("scan/windows/system32")).unwrap();
        fs::create_dir_all(tree.path("scan/windows/temp/old")).unwrap();
        fs::write(tree.path("scan/windows/system32/kernel.dll"), "").unwrap();
        fs::write(tree.path("scan/windows/temp/old/x.tmp"), "").unwrap();
        let p = Protector::new(&Rules {
            trees: vec![tree.path("scan/windows")],
            allowed: vec![tree.path("scan/windows/temp")],
            ..Rules::default()
        });
        let windows = fs::canonicalize(tree.path("scan/windows")).unwrap();
        assert_eq!(
            p.check(&tree.path("scan/windows/system32/kernel.dll"), &tree.scan()),
            Err(Refusal::Protected(windows.clone()))
        );
        assert!(
            p.check(&tree.path("scan/windows/temp/old/x.tmp"), &tree.scan())
                .is_ok()
        );
        assert!(
            p.check(&tree.path("scan/windows/temp/old"), &tree.scan())
                .is_ok()
        );
        // The allowed folder itself and the tree itself stay.
        assert!(
            p.check(&tree.path("scan/windows/temp"), &tree.scan())
                .is_err()
        );
        assert_eq!(
            p.check(&tree.path("scan/windows"), &tree.scan()),
            Err(Refusal::MustStay(windows))
        );
    }

    #[test]
    fn keeps_a_folder_that_must_stay_and_every_folder_above_it() {
        let tree = Tree::new();
        fs::create_dir_all(tree.path("scan/users/me/appdata/cache")).unwrap();
        fs::write(tree.path("scan/users/me/appdata/cache/c.bin"), "").unwrap();
        let p = Protector::new(&Rules {
            folders: vec![tree.path("scan/users/me")],
            ..Rules::default()
        });
        let me = fs::canonicalize(tree.path("scan/users/me")).unwrap();
        assert_eq!(
            p.check(&tree.path("scan/users/me"), &tree.scan()),
            Err(Refusal::MustStay(me.clone()))
        );
        assert_eq!(
            p.check(&tree.path("scan/users"), &tree.scan()),
            Err(Refusal::MustStay(me))
        );
        // What is inside it may be cleaned.
        assert!(
            p.check(
                &tree.path("scan/users/me/appdata/cache/c.bin"),
                &tree.scan()
            )
            .is_ok()
        );
    }

    #[test]
    fn protection_ignores_case() {
        let tree = Tree::new();
        fs::create_dir_all(tree.path("scan/Keep")).unwrap();
        fs::write(tree.path("scan/Keep/file.txt"), "").unwrap();
        let p = Protector::new(&Rules {
            trees: vec![tree.path("scan/KEEP")],
            ..Rules::default()
        });
        assert!(matches!(
            p.check(&tree.path("scan/keep/FILE.TXT"), &tree.scan()),
            Err(Refusal::Protected(_))
        ));
    }

    #[test]
    fn never_touches_the_quarantine() {
        let tree = Tree::new();
        let q = tree.path(&format!("scan/{QUARANTINE_FOLDER}/1"));
        fs::create_dir_all(&q).unwrap();
        fs::write(q.join("item"), "").unwrap();
        assert_eq!(
            nothing_protected().check(&q.join("item"), &tree.scan()),
            Err(Refusal::Quarantine)
        );
    }

    #[test]
    fn the_rules_for_this_computer_protect_windows_and_the_profile() {
        let data = tempfile::tempdir().unwrap();
        let rules = Rules::for_this_computer(data.path(), &[]);
        let windows = PathBuf::from(std::env::var_os("SystemRoot").unwrap());
        let profile = PathBuf::from(std::env::var_os("USERPROFILE").unwrap());
        assert!(rules.trees.contains(&windows));
        assert!(rules.trees.contains(&data.path().to_path_buf()));
        assert!(rules.folders.contains(&profile));
        assert!(rules.allowed.contains(&windows.join("Temp")));
    }
}
