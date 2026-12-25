//! Package caches: downloads that npm, Cargo, Gradle, NuGet and pip keep so they need not fetch
//! them again. What is inside each cache folder is found; the folders and the tools' settings stay.

use super::{Cleaner, Finding, Safety, ScanContext, common};
use std::path::PathBuf;

pub struct PackageCaches;

impl PackageCaches {
    /// Each cache folder with the tool it belongs to.
    fn caches(ctx: &ScanContext) -> Vec<(&'static str, PathBuf)> {
        let mut caches = Vec::new();
        if let Some(local) = &ctx.local_app_data {
            caches.push(("npm", local.join(r"npm-cache\_cacache")));
            caches.push(("NuGet", local.join(r"NuGet\v3-cache")));
            caches.push(("pip", local.join(r"pip\cache")));
        }
        let profile = ctx.user_profile.as_ref();
        if let Some(cargo) = ctx
            .cargo_home
            .clone()
            .or_else(|| profile.map(|p| p.join(".cargo")))
        {
            caches.push(("Cargo", cargo.join(r"registry\cache")));
            caches.push(("Cargo", cargo.join(r"registry\src")));
            caches.push(("Cargo", cargo.join(r"git\checkouts")));
        }
        if let Some(gradle) = ctx
            .gradle_home
            .clone()
            .or_else(|| profile.map(|p| p.join(".gradle")))
        {
            caches.push(("Gradle", gradle.join("caches")));
        }
        if let Some(profile) = profile {
            caches.push(("NuGet", profile.join(r".nuget\packages")));
        }
        caches
    }
}

impl Cleaner for PackageCaches {
    fn id(&self) -> &'static str {
        "package-caches"
    }
    fn safety(&self) -> Safety {
        Safety::CheckFirst
    }
    fn skips_quarantine_by_default(&self) -> bool {
        true
    }
    fn needs_admin(&self) -> bool {
        false
    }
    fn scan(&self, ctx: &ScanContext) -> std::io::Result<Vec<Finding>> {
        let mut found = Vec::new();
        let caches = Self::caches(ctx);
        let total = caches.len();
        for (i, (tool, folder)) in caches.into_iter().enumerate() {
            ctx.progress.report(i, Some(total));
            for mut finding in common::children(&folder)? {
                finding.kind = Some(tool.to_string());
                found.push(finding);
            }
        }
        ctx.progress.report(total, Some(total));
        Ok(found)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cleaners::common::testing::{file, relative};

    #[test]
    fn finds_what_is_in_each_cache_and_leaves_settings() {
        let dir = tempfile::tempdir().unwrap();
        let profile = dir.path().join("me");
        let local = profile.join(r"AppData\Local");
        file(&local, r"npm-cache\_cacache\content-v2\a", 10);
        file(&local, r"npm-cache\_logs\debug.log", 1);
        file(&local, r"NuGet\v3-cache\abc\x.dat", 2);
        file(&local, r"pip\cache\http\y", 3);
        file(&profile, r".cargo\registry\cache\index\serde.crate", 4);
        file(&profile, r".cargo\registry\src\index\serde\lib.rs", 5);
        file(&profile, r".cargo\config.toml", 1);
        file(&profile, r".cargo\bin\cargo.exe", 1);
        file(&profile, r".gradle\caches\modules-2\m", 6);
        file(&profile, r".gradle\gradle.properties", 1);
        file(
            &profile,
            r".nuget\packages\newtonsoft.json\13.0.1\n.nupkg",
            7,
        );

        let ctx = ScanContext {
            user_profile: Some(profile.clone()),
            local_app_data: Some(local),
            ..ScanContext::default()
        };
        let found = PackageCaches.scan(&ctx).unwrap();
        assert_eq!(
            relative(&profile, &found),
            [
                ".cargo/registry/cache/index",
                ".cargo/registry/src/index",
                ".gradle/caches/modules-2",
                ".nuget/packages/newtonsoft.json",
                "AppData/Local/NuGet/v3-cache/abc",
                "AppData/Local/npm-cache/_cacache/content-v2",
                "AppData/Local/pip/cache/http",
            ]
        );
        assert_eq!(
            found.iter().map(|f| f.bytes).sum::<u64>(),
            10 + 2 + 3 + 4 + 5 + 6 + 7
        );
        let cargo: Vec<_> = found
            .iter()
            .filter(|f| f.kind.as_deref() == Some("Cargo"))
            .collect();
        assert_eq!(cargo.len(), 2);
    }

    #[test]
    fn follows_cargo_home_and_gradle_user_home() {
        let dir = tempfile::tempdir().unwrap();
        file(dir.path(), r"cargo\registry\cache\i\a.crate", 1);
        file(dir.path(), r"gradle\caches\b", 1);
        let ctx = ScanContext {
            cargo_home: Some(dir.path().join("cargo")),
            gradle_home: Some(dir.path().join("gradle")),
            ..ScanContext::default()
        };
        assert_eq!(
            relative(dir.path(), &PackageCaches.scan(&ctx).unwrap()),
            ["cargo/registry/cache/i", "gradle/caches/b"]
        );
    }
}
