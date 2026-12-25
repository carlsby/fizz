//! Cleaners find files that can go. They never change anything themselves: what they find is
//! checked by `protect` and moved by `quarantine`, so a bug in a cleaner can at worst find too much.

mod browsers;
pub mod build_folders;
pub(crate) mod common;
mod crash_dumps;
mod game_files;
mod package_caches;
mod recycle_bin;
mod shader_caches;
mod temp;
mod thumbnails;
mod windows_files;

use std::path::PathBuf;

/// How safe it is to remove what a cleaner finds. Only `Safe` categories are part of Quick Clean.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Safety {
    Safe,
    CheckFirst,
    YouDecide,
}

/// The folders on this computer that cleaners look in. Tests point them at temporary folders.
/// How far a scan has come. `total` is `None` while the cleaner cannot know how much is left,
/// such as while it looks for projects.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
pub struct Progress {
    pub done: usize,
    pub total: Option<usize>,
}

/// Where a cleaner reports its progress. Does nothing unless the scan asked for it.
#[derive(Clone, Default)]
pub struct Reporter(Option<std::sync::Arc<dyn Fn(Progress) + Send + Sync>>);

impl Reporter {
    pub fn new(report: impl Fn(Progress) + Send + Sync + 'static) -> Reporter {
        Reporter(Some(std::sync::Arc::new(report)))
    }
    pub fn report(&self, done: usize, total: Option<usize>) {
        if let Some(report) = &self.0 {
            report(Progress { done, total });
        }
    }
}

impl std::fmt::Debug for Reporter {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Reporter")
    }
}

#[derive(Debug, Clone, Default)]
pub struct ScanContext {
    pub temp: Option<PathBuf>,
    pub windows: Option<PathBuf>,
    pub user_profile: Option<PathBuf>,
    pub app_data: Option<PathBuf>,
    pub local_app_data: Option<PathBuf>,
    pub program_data: Option<PathBuf>,
    /// `CARGO_HOME` and `GRADLE_USER_HOME`, when they are set.
    pub cargo_home: Option<PathBuf>,
    pub gradle_home: Option<PathBuf>,
    /// The folders to look for projects in.
    pub project_roots: Vec<PathBuf>,
    /// Steam's folder and CurseForge's Minecraft instances, when they are installed.
    pub steam: Option<PathBuf>,
    pub curseforge_instances: Option<PathBuf>,
    /// The current user's recycle bin folder on each fixed drive.
    pub recycle_bins: Vec<PathBuf>,
    pub progress: Reporter,
}

impl ScanContext {
    /// The folders of this computer, read from the environment.
    pub fn for_this_computer() -> ScanContext {
        let var = |name: &str| std::env::var_os(name).map(PathBuf::from);
        ScanContext {
            temp: var("TEMP"),
            windows: var("SystemRoot"),
            user_profile: var("USERPROFILE"),
            app_data: var("APPDATA"),
            local_app_data: var("LOCALAPPDATA"),
            program_data: var("ProgramData"),
            cargo_home: var("CARGO_HOME"),
            gradle_home: var("GRADLE_USER_HOME"),
            project_roots: var("USERPROFILE").into_iter().collect(),
            steam: crate::games::registry::steam_path(),
            curseforge_instances: var("USERPROFILE")
                .map(|p| p.join(r"curseforge\minecraft\Instances")),
            recycle_bins: {
                let drives: Vec<PathBuf> = crate::drives::list()
                    .into_iter()
                    .map(|d| PathBuf::from(d.root))
                    .collect();
                let sid = var("USERPROFILE").and_then(|p| recycle_bin::current_sid(&p));
                recycle_bin::bins_for(&drives, sid.as_deref())
            },
            progress: Reporter::default(),
        }
    }
}

/// A file or folder a cleaner found.
#[derive(Debug, Clone, Default, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Finding {
    pub path: PathBuf,
    /// The folder the cleaner scanned to find it. The path must be inside it to be cleaned.
    pub scan_root: PathBuf,
    pub bytes: u64,
    /// What kind of thing it is, such as `node_modules`, when a cleaner finds several kinds.
    pub kind: Option<String>,
    /// The project it belongs to, for build folders.
    pub project: Option<PathBuf>,
    /// When it, or its project, was last changed, in milliseconds since 1970.
    pub last_used: Option<i64>,
    /// Paths that go with it and are cleaned after it, only if it was cleaned. Not shown.
    #[serde(skip)]
    pub companions: Vec<PathBuf>,
}

pub trait Cleaner: Send + Sync {
    fn id(&self) -> &'static str;
    fn safety(&self) -> Safety;
    /// Whether what it finds is removed straight away by default, because it rebuilds itself.
    fn skips_quarantine_by_default(&self) -> bool;
    fn needs_admin(&self) -> bool;
    /// Finds what can go. Never changes anything.
    fn scan(&self, ctx: &ScanContext) -> std::io::Result<Vec<Finding>>;
}

/// Every cleaner Ploof has.
pub struct Registry {
    cleaners: Vec<Box<dyn Cleaner>>,
}

impl Registry {
    pub fn new(cleaners: Vec<Box<dyn Cleaner>>) -> Registry {
        Registry { cleaners }
    }

    pub fn all(&self) -> impl Iterator<Item = &dyn Cleaner> {
        self.cleaners.iter().map(|c| c.as_ref())
    }

    pub fn get(&self, id: &str) -> Option<&dyn Cleaner> {
        self.all().find(|c| c.id() == id)
    }

    /// The cleaners Quick Clean runs: the safe ones that need no administrator rights.
    pub fn quick_clean(&self) -> impl Iterator<Item = &dyn Cleaner> {
        self.all()
            .filter(|c| c.safety() == Safety::Safe && !c.needs_admin())
    }
}

/// Ploof's cleaners, in the order the interface shows them.
pub fn registry() -> Registry {
    Registry::new(vec![
        Box::new(temp::Temp),
        Box::new(browsers::Browsers),
        Box::new(thumbnails::Thumbnails),
        Box::new(crash_dumps::CrashDumps),
        Box::new(shader_caches::ShaderCaches),
        Box::new(recycle_bin::RecycleBin),
        Box::new(windows_files::WindowsUpdate),
        Box::new(windows_files::WindowsOld),
        Box::new(build_folders::BuildFolders),
        Box::new(package_caches::PackageCaches),
        Box::new(game_files::ModPacks),
        Box::new(game_files::GameCaptures),
    ])
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::protect::{Protector, Rules};
    use crate::quarantine::{self, Request};
    use std::fs;

    /// Finds everything directly in the temp folder.
    struct FakeTemp;

    impl Cleaner for FakeTemp {
        fn id(&self) -> &'static str {
            "fake-temp"
        }
        fn safety(&self) -> Safety {
            Safety::Safe
        }
        fn skips_quarantine_by_default(&self) -> bool {
            false
        }
        fn needs_admin(&self) -> bool {
            false
        }
        fn scan(&self, ctx: &ScanContext) -> std::io::Result<Vec<Finding>> {
            let Some(root) = &ctx.temp else {
                return Ok(Vec::new());
            };
            fs::read_dir(root)?
                .map(|entry| {
                    let path = entry?.path();
                    let bytes = quarantine::size_of(&path);
                    Ok(Finding {
                        path,
                        scan_root: root.clone(),
                        bytes,
                        ..Finding::default()
                    })
                })
                .collect()
        }
    }

    struct Risky(Safety, bool);

    impl Cleaner for Risky {
        fn id(&self) -> &'static str {
            "risky"
        }
        fn safety(&self) -> Safety {
            self.0
        }
        fn skips_quarantine_by_default(&self) -> bool {
            false
        }
        fn needs_admin(&self) -> bool {
            self.1
        }
        fn scan(&self, _: &ScanContext) -> std::io::Result<Vec<Finding>> {
            Ok(Vec::new())
        }
    }

    #[test]
    fn finds_cleaners_by_id_and_picks_the_safe_ones_for_quick_clean() {
        let registry = Registry::new(vec![
            Box::new(FakeTemp),
            Box::new(Risky(Safety::CheckFirst, false)),
        ]);
        assert_eq!(registry.get("fake-temp").map(|c| c.id()), Some("fake-temp"));
        assert!(registry.get("nope").is_none());
        let quick: Vec<_> = registry.quick_clean().map(|c| c.id()).collect();
        assert_eq!(quick, ["fake-temp"]);
        let admin = Registry::new(vec![Box::new(Risky(Safety::Safe, true))]);
        assert_eq!(admin.quick_clean().count(), 0);
    }

    #[test]
    fn a_scan_changes_nothing_and_its_findings_can_be_cleaned() {
        let dir = tempfile::tempdir().unwrap();
        let temp = dir.path().join("temp");
        fs::create_dir_all(temp.join("folder")).unwrap();
        fs::write(temp.join("a.tmp"), "aaa").unwrap();
        fs::write(temp.join("folder/b.tmp"), "b").unwrap();
        let ctx = ScanContext {
            temp: Some(temp.clone()),
            ..ScanContext::default()
        };

        let mut findings = FakeTemp.scan(&ctx).unwrap();
        findings.sort_by(|a, b| a.path.cmp(&b.path));
        assert_eq!(findings.iter().map(|f| f.bytes).collect::<Vec<_>>(), [3, 1]);
        assert!(temp.join("a.tmp").exists() && temp.join("folder/b.tmp").exists());

        let conn = crate::db::in_memory();
        let q = dir.path().join("q");
        let reports = std::cell::RefCell::new(Vec::new());
        let outcome = quarantine::clean(
            &conn,
            &Protector::new(&Rules::default()),
            &move |_| q.clone(),
            &Request {
                category: FakeTemp.id(),
                items: &findings,
                skip_quarantine: false,
                progress: Some(&|done, total| reports.borrow_mut().push((done, total))),
            },
        )
        .unwrap();
        assert_eq!((outcome.done, outcome.bytes), (2, 4));
        let reports = reports.into_inner();
        assert_eq!(reports.len(), 3);
        assert_eq!((reports[0], reports[2]), ((0, 4), (4, 4)));
        assert_eq!(fs::read_dir(&temp).unwrap().count(), 0);
    }

    #[test]
    fn every_cleaner_has_its_own_id() {
        let ids: Vec<&str> = registry().all().map(|c| c.id()).collect();
        let unique: std::collections::HashSet<_> = ids.iter().collect();
        assert_eq!(
            ids,
            [
                "temp",
                "browsers",
                "thumbnails",
                "crash-dumps",
                "shader-caches",
                "recycle-bin",
                "windows-update",
                "windows-old",
                "build-folders",
                "package-caches",
                "mod-packs",
                "game-captures",
            ]
        );
        assert_eq!(unique.len(), ids.len());
    }
}
