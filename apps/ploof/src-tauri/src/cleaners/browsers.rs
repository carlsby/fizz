//! Browser caches: what is inside the cache folders of every Chrome, Edge and Brave profile, and
//! of every Firefox profile. Cookies, history, passwords and settings live elsewhere and are never
//! found. The cache folders themselves stay.

use super::{Cleaner, Finding, Safety, ScanContext, common};
use std::path::{Path, PathBuf};

/// The `User Data` folders of Chromium-based browsers, under `%LOCALAPPDATA%`.
const CHROMIUM: &[&str] = &[
    r"Google\Chrome\User Data",
    r"Microsoft\Edge\User Data",
    r"BraveSoftware\Brave-Browser\User Data",
];

/// Cache folders inside a Chromium profile.
const CHROMIUM_CACHES: &[&str] = &[
    "Cache",
    "Code Cache",
    "GPUCache",
    r"Service Worker\CacheStorage",
];

pub struct Browsers;

impl Browsers {
    fn cache_folders(local: &Path) -> Vec<PathBuf> {
        let mut folders = Vec::new();
        for user_data in CHROMIUM.iter().map(|p| local.join(p)) {
            for profile in common::sub_folders(&user_data) {
                let name = profile
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .to_string();
                if name != "Default" && !name.starts_with("Profile ") {
                    continue;
                }
                folders.extend(CHROMIUM_CACHES.iter().map(|c| profile.join(c)));
            }
            // Shared caches next to the profiles.
            folders.push(user_data.join("ShaderCache"));
            folders.push(user_data.join("GrShaderCache"));
        }
        let firefox = local.join(r"Mozilla\Firefox\Profiles");
        folders.extend(
            common::sub_folders(&firefox)
                .into_iter()
                .map(|p| p.join("cache2")),
        );
        folders
    }
}

impl Cleaner for Browsers {
    fn id(&self) -> &'static str {
        "browsers"
    }
    fn safety(&self) -> Safety {
        Safety::Safe
    }
    fn skips_quarantine_by_default(&self) -> bool {
        true
    }
    fn needs_admin(&self) -> bool {
        false
    }
    fn scan(&self, ctx: &ScanContext) -> std::io::Result<Vec<Finding>> {
        let Some(local) = &ctx.local_app_data else {
            return Ok(Vec::new());
        };
        let mut found = Vec::new();
        for folder in Self::cache_folders(local) {
            found.extend(common::children(&folder)?);
        }
        Ok(found)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cleaners::common::testing::{file, relative};

    #[test]
    fn finds_the_caches_of_every_profile_and_nothing_else() {
        let dir = tempfile::tempdir().unwrap();
        let local = dir.path();
        let chrome = r"Google\Chrome\User Data";
        file(
            local,
            &format!(r"{chrome}\Default\Cache\Cache_Data\data_0"),
            40,
        );
        file(local, &format!(r"{chrome}\Default\Code Cache\js\index"), 4);
        file(local, &format!(r"{chrome}\Profile 2\GPUCache\data_1"), 2);
        file(local, &format!(r"{chrome}\Default\Cookies"), 1);
        file(local, &format!(r"{chrome}\Default\History"), 1);
        file(local, &format!(r"{chrome}\Default\Login Data"), 1);
        file(local, &format!(r"{chrome}\System Profile\Cache\x"), 1);
        file(local, &format!(r"{chrome}\ShaderCache\a"), 3);
        file(
            local,
            r"Microsoft\Edge\User Data\Default\Cache\Cache_Data\f_0001",
            8,
        );
        file(
            local,
            r"Mozilla\Firefox\Profiles\abc.default-release\cache2\entries\E1",
            6,
        );
        file(
            local,
            r"Mozilla\Firefox\Profiles\abc.default-release\places.sqlite",
            1,
        );

        let ctx = ScanContext {
            local_app_data: Some(local.into()),
            ..ScanContext::default()
        };
        let found = Browsers.scan(&ctx).unwrap();
        assert_eq!(
            relative(local, &found),
            [
                "Google/Chrome/User Data/Default/Cache/Cache_Data",
                "Google/Chrome/User Data/Default/Code Cache/js",
                "Google/Chrome/User Data/Profile 2/GPUCache/data_1",
                "Google/Chrome/User Data/ShaderCache/a",
                "Microsoft/Edge/User Data/Default/Cache/Cache_Data",
                "Mozilla/Firefox/Profiles/abc.default-release/cache2/entries",
            ]
        );
        assert_eq!(
            found.iter().map(|f| f.bytes).sum::<u64>(),
            40 + 4 + 2 + 3 + 8 + 6
        );
        // Each finding was found in its cache folder, which stays.
        assert!(
            found
                .iter()
                .all(|f| f.path.parent() == Some(f.scan_root.as_path()))
        );
    }

    #[test]
    fn no_browsers_means_nothing_found() {
        let dir = tempfile::tempdir().unwrap();
        let ctx = ScanContext {
            local_app_data: Some(dir.path().into()),
            ..ScanContext::default()
        };
        assert!(Browsers.scan(&ctx).unwrap().is_empty());
    }
}
