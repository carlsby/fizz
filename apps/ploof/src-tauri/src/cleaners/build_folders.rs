//! Build folders in projects: `node_modules`, Rust's `target`, Unity's `Library` and others. Each is
//! found only next to the file that marks its kind of project, so a folder that merely has the
//! same name is left alone. Every finding carries when its project was last changed.
//!
//! The walk never follows links or junctions, never goes into a build folder it found, and skips
//! hidden folders, AppData and system folders.

use super::{Cleaner, Finding, Reporter, Safety, ScanContext};
use crate::protect::QUARANTINE_FOLDER;
use crate::quarantine::size_of;
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::UNIX_EPOCH;

/// How deep below a project folder the walk goes.
const MAX_DEPTH: usize = 12;

/// Folders the walk never goes into.
const SKIP: &[&str] = &[
    "AppData",
    "Windows",
    "Program Files",
    "Program Files (x86)",
    "ProgramData",
    "$Recycle.Bin",
    "System Volume Information",
    QUARANTINE_FOLDER,
];

/// A kind of build folder: its name, a label, and whether a folder with that name in `project`
/// is one.
struct Kind {
    folder: &'static str,
    label: &'static str,
    is_build_folder: fn(project: &Path, folder: &Path) -> bool,
}

const KINDS: &[Kind] = &[
    Kind {
        folder: "node_modules",
        label: "node_modules",
        is_build_folder: has_package_json,
    },
    Kind {
        folder: ".next",
        label: "Next.js",
        is_build_folder: has_package_json,
    },
    Kind {
        folder: "target",
        label: "Rust",
        is_build_folder: is_cargo_target,
    },
    Kind {
        folder: "Library",
        label: "Unity",
        is_build_folder: is_unity_project,
    },
    Kind {
        folder: "obj",
        label: ".NET",
        is_build_folder: is_dotnet_project,
    },
    Kind {
        folder: "bin",
        label: ".NET",
        is_build_folder: is_dotnet_project,
    },
    Kind {
        folder: "build",
        label: "Gradle",
        is_build_folder: is_gradle_project,
    },
    Kind {
        folder: ".gradle",
        label: "Gradle",
        is_build_folder: is_gradle_project,
    },
];

fn has_package_json(project: &Path, _: &Path) -> bool {
    project.join("package.json").is_file()
}

fn is_cargo_target(project: &Path, folder: &Path) -> bool {
    project.join("Cargo.toml").is_file() || folder.join("CACHEDIR.TAG").is_file()
}

fn is_unity_project(project: &Path, _: &Path) -> bool {
    project.join("Assets").is_dir() && project.join("ProjectSettings").is_dir()
}

fn is_dotnet_project(project: &Path, _: &Path) -> bool {
    let Ok(entries) = fs::read_dir(project) else {
        return false;
    };
    entries.flatten().any(|e| {
        let name = e.file_name().to_string_lossy().to_ascii_lowercase();
        name.ends_with(".csproj") || name.ends_with(".fsproj") || name.ends_with(".vbproj")
    })
}

fn is_gradle_project(project: &Path, _: &Path) -> bool {
    [
        "build.gradle",
        "build.gradle.kts",
        "settings.gradle",
        "settings.gradle.kts",
    ]
    .iter()
    .any(|f| project.join(f).is_file())
}

pub struct BuildFolders;

impl Cleaner for BuildFolders {
    fn id(&self) -> &'static str {
        "build-folders"
    }
    fn safety(&self) -> Safety {
        Safety::CheckFirst
    }
    fn skips_quarantine_by_default(&self) -> bool {
        false
    }
    fn needs_admin(&self) -> bool {
        false
    }
    fn scan(&self, ctx: &ScanContext) -> std::io::Result<Vec<Finding>> {
        let mut found = Vec::new();
        for root in &ctx.project_roots {
            find(root, root, 0, &mut found, &ctx.progress);
        }
        add_sizes(&mut found, &ctx.progress);
        found.sort_by_key(|f| f.last_used.unwrap_or(0));
        Ok(found)
    }
}

/// Finds the build folders below `dir`, without their sizes.
fn find(root: &Path, dir: &Path, depth: usize, found: &mut Vec<Finding>, progress: &Reporter) {
    if depth > MAX_DEPTH {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        // The entry's own type: a link or junction is not a folder here, so it is never followed.
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        if !kind.is_dir() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        let path = entry.path();
        if let Some(k) = KINDS
            .iter()
            .find(|k| k.folder == name && (k.is_build_folder)(dir, &path))
        {
            found.push(Finding {
                scan_root: root.to_path_buf(),
                kind: Some(k.label.to_string()),
                project: Some(dir.to_path_buf()),
                last_used: last_changed(dir),
                path,
                ..Finding::default()
            });
            progress.report(found.len(), None);
            continue;
        }
        if name.starts_with('.') || SKIP.iter().any(|s| s.eq_ignore_ascii_case(&name)) {
            continue;
        }
        find(root, &path, depth + 1, found, progress);
    }
}

/// Measures the build folders, several at a time: most of a scan is spent counting the files in
/// `node_modules` folders.
fn add_sizes(found: &mut [Finding], progress: &Reporter) {
    let total = found.len();
    let done = AtomicUsize::new(0);
    progress.report(0, Some(total));
    let threads = std::thread::available_parallelism()
        .map_or(4, |n| n.get())
        .min(16);
    let chunk = found.len().div_ceil(threads).max(1);
    std::thread::scope(|scope| {
        for part in found.chunks_mut(chunk) {
            let done = &done;
            scope.spawn(move || {
                for finding in part {
                    finding.bytes = size_of(&finding.path);
                    progress.report(done.fetch_add(1, Ordering::Relaxed) + 1, Some(total));
                }
            });
        }
    });
}

/// When a project was last changed: the newest change time of its files and of the files one
/// folder down, leaving out build folders and hidden folders (such as `.git`, which changes on a
/// fetch).
pub fn last_changed(project: &Path) -> Option<i64> {
    let mut newest: Option<i64> = None;
    let mut look = |path: &Path| {
        if let Some(ms) = modified_ms(path) {
            newest = Some(newest.map_or(ms, |n| n.max(ms)));
        }
    };
    let Ok(entries) = fs::read_dir(project) else {
        return None;
    };
    for entry in entries.flatten().take(2000) {
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || KINDS.iter().any(|k| k.folder == name) {
            continue;
        }
        let path = entry.path();
        match entry.file_type() {
            Ok(t) if t.is_dir() => {
                if let Ok(inner) = fs::read_dir(&path) {
                    for e in inner.flatten().take(500) {
                        look(&e.path());
                    }
                }
            }
            Ok(t) if t.is_file() => look(&path),
            _ => {}
        }
    }
    newest
}

pub fn modified_ms(path: &Path) -> Option<i64> {
    let modified = fs::symlink_metadata(path).ok()?.modified().ok()?;
    Some(modified.duration_since(UNIX_EPOCH).ok()?.as_millis() as i64)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cleaners::common::testing::{file, relative};
    use std::time::{Duration, SystemTime};

    fn scan(root: &Path) -> Vec<Finding> {
        let ctx = ScanContext {
            project_roots: vec![root.to_path_buf()],
            ..ScanContext::default()
        };
        BuildFolders.scan(&ctx).unwrap()
    }

    fn set_modified(path: &Path, days_ago: u64) {
        let time = SystemTime::now() - Duration::from_secs(days_ago * 24 * 60 * 60);
        fs::File::options()
            .write(true)
            .open(path)
            .unwrap()
            .set_modified(time)
            .unwrap();
    }

    #[test]
    fn finds_build_folders_next_to_their_project_files() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        file(root, "web/package.json", 1);
        file(root, "web/node_modules/react/index.js", 100);
        file(root, "web/.next/cache/x", 10);
        file(root, "rust/Cargo.toml", 1);
        file(root, "rust/target/debug/app.exe", 50);
        file(root, "game/Assets/a.png", 1);
        file(root, "game/ProjectSettings/p.asset", 1);
        file(root, "game/Library/cache.bin", 70);
        file(root, "dotnet/App.csproj", 1);
        file(root, "dotnet/bin/App.dll", 5);
        file(root, "dotnet/obj/project.assets.json", 5);
        file(root, "android/build.gradle", 1);
        file(root, "android/build/out.apk", 20);

        let found = scan(root);
        assert_eq!(
            relative(root, &found),
            [
                "android/build",
                "dotnet/bin",
                "dotnet/obj",
                "game/Library",
                "rust/target",
                "web/.next",
                "web/node_modules",
            ]
        );
        let node = found
            .iter()
            .find(|f| f.path.ends_with("node_modules"))
            .unwrap();
        assert_eq!(node.bytes, 100);
        assert_eq!(node.kind.as_deref(), Some("node_modules"));
        assert_eq!(node.project.as_deref(), Some(root.join("web").as_path()));
        assert!(found.iter().all(|f| f.scan_root == root));
    }

    #[test]
    fn leaves_folders_that_only_have_the_same_name() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        file(root, "notes/node_modules/keep.txt", 1);
        file(root, "photos/Library/keep.jpg", 1);
        file(root, "docs/target/keep.md", 1);
        file(root, "docs/build/keep.pdf", 1);
        file(root, "docs/bin/keep.txt", 1);
        assert!(scan(root).is_empty());
    }

    #[test]
    fn does_not_look_inside_build_folders_hidden_folders_or_app_data() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        file(root, "web/package.json", 1);
        file(root, "web/node_modules/dep/package.json", 1);
        file(root, "web/node_modules/dep/node_modules/x.js", 1);
        file(root, ".hidden/app/package.json", 1);
        file(root, ".hidden/app/node_modules/x.js", 1);
        file(root, "AppData/Local/tool/package.json", 1);
        file(root, "AppData/Local/tool/node_modules/x.js", 1);
        assert_eq!(relative(root, &scan(root)), ["web/node_modules"]);
    }

    #[test]
    fn a_target_without_cargo_toml_is_found_by_its_cache_tag() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        file(root, "ws/crate/target/CACHEDIR.TAG", 1);
        assert_eq!(relative(root, &scan(root)), ["ws/crate/target"]);
    }

    #[test]
    fn never_follows_a_junction() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("root");
        file(dir.path(), "elsewhere/app/package.json", 1);
        file(dir.path(), "elsewhere/app/node_modules/x.js", 1);
        fs::create_dir_all(&root).unwrap();
        let status = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(root.join("link"))
            .arg(dir.path().join("elsewhere"))
            .stdout(std::process::Stdio::null())
            .status()
            .unwrap();
        assert!(status.success());
        assert!(scan(&root).is_empty());
    }

    #[test]
    fn reports_projects_found_then_measured() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        for name in ["a", "b"] {
            file(root, &format!("{name}/package.json"), 1);
            file(root, &format!("{name}/node_modules/x.js"), 1);
        }
        let seen = std::sync::Arc::new(parking_lot::Mutex::new(Vec::new()));
        let log = seen.clone();
        let ctx = ScanContext {
            project_roots: vec![root.to_path_buf()],
            progress: Reporter::new(move |p| log.lock().push((p.done, p.total))),
            ..ScanContext::default()
        };
        BuildFolders.scan(&ctx).unwrap();
        let mut seen = seen.lock().clone();
        // Measuring runs on several threads, so its reports may come in any order.
        seen[3..].sort();
        assert_eq!(
            seen,
            [
                (1, None),
                (2, None),
                (0, Some(2)),
                (1, Some(2)),
                (2, Some(2))
            ]
        );
    }

    #[test]
    fn sorts_the_oldest_projects_first_by_their_own_files() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        for (name, days) in [("new", 2), ("old", 400), ("mid", 40)] {
            let manifest = file(root, &format!("{name}/package.json"), 1);
            let source = file(root, &format!("{name}/src/index.ts"), 1);
            set_modified(&manifest, days);
            set_modified(&source, days);
            // The build folder is new, but it does not count.
            file(root, &format!("{name}/node_modules/x.js"), 1);
        }
        let found = scan(root);
        assert_eq!(
            relative(root, &found),
            ["mid/node_modules", "new/node_modules", "old/node_modules"]
        );
        let order: Vec<&str> = found
            .iter()
            .map(|f| {
                f.project
                    .as_ref()
                    .unwrap()
                    .file_name()
                    .unwrap()
                    .to_str()
                    .unwrap()
            })
            .collect();
        assert_eq!(order, ["old", "mid", "new"]);
        let day = 24 * 60 * 60 * 1000;
        let age = |i: usize| (fizz_core::store::now_ms() - found[i].last_used.unwrap()) / day;
        assert_eq!((age(0), age(1), age(2)), (400, 40, 2));
    }
}

/// Live check against the real user folder: `cargo test -p ploof --lib -- --ignored --nocapture`.
/// Only reads.
#[cfg(test)]
mod live {
    use super::*;
    use std::time::Instant;

    #[test]
    #[ignore]
    fn scan_the_user_folder() {
        let ctx = ScanContext::for_this_computer();
        let start = Instant::now();
        let mut projects = Vec::new();
        for root in &ctx.project_roots {
            let mut found = Vec::new();
            find(root, root, 0, &mut found, &Reporter::default());
            projects.extend(found);
        }
        println!(
            "walk: {} build folders in {:?}",
            projects.len(),
            start.elapsed()
        );
        let start = Instant::now();
        let found = BuildFolders.scan(&ctx).unwrap();
        let bytes: u64 = found.iter().map(|f| f.bytes).sum();
        println!(
            "scan: {} build folders, {} MB in {:?}",
            found.len(),
            bytes / 1_048_576,
            start.elapsed()
        );
    }
}
