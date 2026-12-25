//! Leftovers of games: CurseForge mod packs, and recorded clips and screenshots. Both are found
//! oldest first with when they were last used, so recent ones can start unticked.

use super::{Cleaner, Finding, Safety, ScanContext, build_folders::modified_ms};
use crate::games::iso_ms;
use crate::quarantine::size_of;
use std::fs;
use std::path::Path;

/// CurseForge's Minecraft instances: each is a whole mod pack with its worlds.
pub struct ModPacks;

impl Cleaner for ModPacks {
    fn id(&self) -> &'static str {
        "mod-packs"
    }
    fn safety(&self) -> Safety {
        Safety::YouDecide
    }
    fn skips_quarantine_by_default(&self) -> bool {
        false
    }
    fn needs_admin(&self) -> bool {
        false
    }
    fn scan(&self, ctx: &ScanContext) -> std::io::Result<Vec<Finding>> {
        let Some(root) = &ctx.curseforge_instances else {
            return Ok(Vec::new());
        };
        let Ok(entries) = fs::read_dir(root) else {
            return Ok(Vec::new());
        };
        let mut found = Vec::new();
        for entry in entries.flatten() {
            let path = entry.path();
            let info = fs::read(path.join("minecraftinstance.json"))
                .ok()
                .and_then(|bytes| {
                    let text = String::from_utf8_lossy(&bytes)
                        .trim_start_matches('\u{feff}')
                        .to_string();
                    serde_json::from_str::<serde_json::Value>(&text).ok()
                });
            let Some(info) = info else { continue };
            let time = |key: &str| info.get(key).and_then(|v| v.as_str()).and_then(iso_ms);
            // Never played: when it was installed.
            let last_used = time("lastPlayed")
                .filter(|&ms| ms > 0)
                .or_else(|| time("installDate").filter(|&ms| ms > 0))
                .or_else(|| modified_ms(&path));
            found.push(Finding {
                bytes: size_of(&path),
                scan_root: root.clone(),
                kind: Some("CurseForge".into()),
                project: info.get("name").and_then(|v| v.as_str()).map(Into::into),
                last_used: Some(last_used.unwrap_or(0)),
                path,
                ..Finding::default()
            });
        }
        found.sort_by_key(|f| f.last_used);
        Ok(found)
    }
}

/// Clips and screenshots recorded by the Xbox Game Bar and by Steam.
pub struct GameCaptures;

impl Cleaner for GameCaptures {
    fn id(&self) -> &'static str {
        "game-captures"
    }
    fn safety(&self) -> Safety {
        Safety::YouDecide
    }
    fn skips_quarantine_by_default(&self) -> bool {
        false
    }
    fn needs_admin(&self) -> bool {
        false
    }
    fn scan(&self, ctx: &ScanContext) -> std::io::Result<Vec<Finding>> {
        let mut found = Vec::new();
        if let Some(profile) = &ctx.user_profile {
            add_children(&profile.join(r"Videos\Captures"), "Game Bar", &mut found);
        }
        if let Some(steam) = &ctx.steam
            && let Ok(users) = fs::read_dir(steam.join("userdata"))
        {
            for user in users.flatten() {
                let recordings = user.path().join("gamerecordings");
                add_children(&recordings.join("clips"), "Steam", &mut found);
                add_children(&recordings.join("video"), "Steam", &mut found);
            }
        }
        found.sort_by_key(|f| f.last_used);
        Ok(found)
    }
}

fn add_children(dir: &Path, kind: &str, found: &mut Vec<Finding>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        found.push(Finding {
            bytes: size_of(&path),
            scan_root: dir.to_path_buf(),
            kind: Some(kind.into()),
            project: None,
            last_used: Some(modified_ms(&path).unwrap_or(0)),
            path,
            ..Finding::default()
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cleaners::common::testing::{file, relative};

    #[test]
    fn finds_mod_packs_oldest_first() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let json = |name: &str, text: &str| {
            fs::create_dir_all(root.join(name)).unwrap();
            fs::write(root.join(name).join("minecraftinstance.json"), text).unwrap();
        };
        json(
            "new",
            r#"{"name":"New","lastPlayed":"2026-07-13T22:15:18Z"}"#,
        );
        json(
            "old",
            r#"{"name":"Old","lastPlayed":"2024-01-01T00:00:00Z"}"#,
        );
        json(
            "unplayed",
            r#"{"name":"Unplayed","lastPlayed":"0001-01-01T00:00:00","installDate":"2025-05-01T00:00:00Z"}"#,
        );
        file(root, r"old\mods\a.jar", 9);
        fs::create_dir_all(root.join("loose-folder")).unwrap();

        let ctx = ScanContext {
            curseforge_instances: Some(root.to_path_buf()),
            ..ScanContext::default()
        };
        let found = ModPacks.scan(&ctx).unwrap();
        let names: Vec<_> = found
            .iter()
            .map(|f| f.project.as_ref().unwrap().to_str().unwrap())
            .collect();
        assert_eq!(names, ["Old", "Unplayed", "New"]);
        assert!(found[0].bytes >= 9);
        assert_eq!(found[1].last_used, iso_ms("2025-05-01T00:00:00Z"));
    }

    #[test]
    fn finds_game_bar_and_steam_recordings() {
        let dir = tempfile::tempdir().unwrap();
        let profile = dir.path().join("me");
        let steam = dir.path().join("Steam");
        file(&profile, r"Videos\Captures\Game 2026-01-01.mp4", 10);
        file(&profile, r"Videos\Holiday.mp4", 10);
        file(&steam, r"userdata\123\gamerecordings\clips\clip_1\a.m4s", 4);
        file(&steam, r"userdata\123\gamerecordings\video\bg_1\b.m4s", 3);
        file(&steam, r"userdata\123\config\localconfig.vdf", 1);

        let ctx = ScanContext {
            user_profile: Some(profile.clone()),
            steam: Some(steam.clone()),
            ..ScanContext::default()
        };
        let found = GameCaptures.scan(&ctx).unwrap();
        let mut paths = relative(dir.path(), &found);
        paths.sort();
        assert_eq!(
            paths,
            [
                "Steam/userdata/123/gamerecordings/clips/clip_1",
                "Steam/userdata/123/gamerecordings/video/bg_1",
                "me/Videos/Captures/Game 2026-01-01.mp4",
            ]
        );
        assert!(found.iter().all(|f| f.last_used.is_some()));
    }
}
