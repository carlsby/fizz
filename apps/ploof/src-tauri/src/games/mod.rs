//! Installed games, read from each launcher's own files: Steam's library manifests, Epic's install
//! manifests, Battle.net's uninstall entries and config, and CurseForge's Minecraft instances.
//! Nothing here changes anything. Games are uninstalled through their own launcher.

pub mod vdf;

use crate::quarantine::size_of;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Launcher {
    Steam,
    Epic,
    BattleNet,
    CurseForge,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Game {
    pub launcher: Launcher,
    /// The launcher's id for the game: Steam's app id, Epic's app name, Battle.net's uid, or the
    /// CurseForge instance's folder name.
    pub id: String,
    pub name: String,
    pub path: PathBuf,
    pub bytes: u64,
    /// When it was last played, in milliseconds since 1970. `Some(0)` means never; `None` means
    /// the launcher does not say.
    pub last_played: Option<i64>,
}

/// A Battle.net game's uninstall entry in the registry.
#[derive(Debug, Clone, PartialEq)]
pub struct BlizzardEntry {
    pub name: String,
    pub install: PathBuf,
    /// The product uid from the uninstall command, such as `wow_classic`.
    pub uid: Option<String>,
}

/// Where each launcher keeps its files on this computer.
#[derive(Debug, Clone, Default)]
pub struct Sources {
    pub steam: Option<PathBuf>,
    pub epic_manifests: Option<PathBuf>,
    pub battle_net: Vec<BlizzardEntry>,
    pub battle_net_config: Option<PathBuf>,
    pub curseforge_instances: Option<PathBuf>,
}

impl Sources {
    pub fn for_this_computer() -> Sources {
        let var = |name: &str| std::env::var_os(name).map(PathBuf::from);
        Sources {
            steam: registry::steam_path(),
            epic_manifests: var("ProgramData")
                .map(|p| p.join(r"Epic\EpicGamesLauncher\Data\Manifests")),
            battle_net: registry::blizzard_entries(),
            battle_net_config: var("APPDATA").map(|p| p.join(r"Battle.net\Battle.net.config")),
            curseforge_instances: var("USERPROFILE")
                .map(|p| p.join(r"curseforge\minecraft\Instances")),
        }
    }
}

/// Every installed game, oldest played first, never played before that, unknown last.
pub fn list(sources: &Sources) -> Vec<Game> {
    let mut games = Vec::new();
    if let Some(steam) = &sources.steam {
        games.extend(steam_games(steam));
    }
    if let Some(dir) = &sources.epic_manifests {
        games.extend(epic_games(dir));
    }
    games.extend(battle_net_games(
        &sources.battle_net,
        sources.battle_net_config.as_deref(),
    ));
    if let Some(dir) = &sources.curseforge_instances {
        games.extend(curseforge_instances(dir));
    }
    measure(&mut games);
    games.sort_by_key(|g| (g.last_played.is_none(), g.last_played.unwrap_or(0)));
    games
}

/// Measures the games whose launcher does not give a size, several at a time.
fn measure(games: &mut [Game]) {
    let mut unmeasured: Vec<&mut Game> = games.iter_mut().filter(|g| g.bytes == 0).collect();
    let threads = std::thread::available_parallelism()
        .map_or(4, |n| n.get())
        .min(8);
    let chunk = unmeasured.len().div_ceil(threads).max(1);
    std::thread::scope(|scope| {
        for part in unmeasured.chunks_mut(chunk) {
            scope.spawn(move || {
                for game in part {
                    game.bytes = size_of(&game.path);
                }
            });
        }
    });
}

// ----- Steam ----------------------------------------------------------------

/// Steam's own tools that are not games.
const STEAM_TOOLS: &[&str] = &["228980"];

fn steam_games(steam: &Path) -> Vec<Game> {
    let mut libraries = vec![steam.to_path_buf()];
    if let Ok(text) = fs::read_to_string(steam.join(r"steamapps\libraryfolders.vdf")) {
        let doc = vdf::parse(&text);
        if let Some(root) = doc.block("libraryfolders") {
            for (_, lib) in root.blocks() {
                if let Some(path) = lib.text("path") {
                    let path = PathBuf::from(path);
                    if !libraries.iter().any(|l| same_path(l, &path)) {
                        libraries.push(path);
                    }
                }
            }
        }
    }
    let mut games = Vec::new();
    for library in libraries {
        let apps = library.join("steamapps");
        let Ok(entries) = fs::read_dir(&apps) else {
            continue;
        };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if !(name.starts_with("appmanifest_") && name.ends_with(".acf")) {
                continue;
            }
            let Ok(text) = fs::read_to_string(entry.path()) else {
                continue;
            };
            let doc = vdf::parse(&text);
            let Some(app) = doc.block("AppState") else {
                continue;
            };
            let (Some(id), Some(title), Some(dir)) =
                (app.text("appid"), app.text("name"), app.text("installdir"))
            else {
                continue;
            };
            if STEAM_TOOLS.contains(&id) {
                continue;
            }
            games.push(Game {
                launcher: Launcher::Steam,
                id: id.to_string(),
                name: title.to_string(),
                path: apps.join("common").join(dir),
                bytes: app
                    .text("SizeOnDisk")
                    .and_then(|s| s.parse().ok())
                    .unwrap_or(0),
                last_played: app
                    .text("LastPlayed")
                    .and_then(|s| s.parse::<i64>().ok())
                    .map(|s| s * 1000),
            });
        }
    }
    games
}

fn same_path(a: &Path, b: &Path) -> bool {
    let norm = |p: &Path| {
        p.to_string_lossy()
            .replace('/', "\\")
            .trim_end_matches('\\')
            .to_lowercase()
    };
    norm(a) == norm(b)
}

// ----- Epic -----------------------------------------------------------------

fn epic_games(manifests: &Path) -> Vec<Game> {
    let Ok(entries) = fs::read_dir(manifests) else {
        return Vec::new();
    };
    let mut games = Vec::new();
    for entry in entries.flatten() {
        if entry
            .path()
            .extension()
            .is_none_or(|e| !e.eq_ignore_ascii_case("item"))
        {
            continue;
        }
        let Some(item) = read_json(&entry.path()) else {
            continue;
        };
        let text = |k: &str| item.get(k).and_then(|v| v.as_str()).map(str::to_string);
        let (Some(name), Some(location), Some(app)) = (
            text("DisplayName"),
            text("InstallLocation"),
            text("AppName"),
        ) else {
            continue;
        };
        // Add-ons share their game's folder and are not games of their own.
        if item.get("bIsApplication").and_then(|v| v.as_bool()) == Some(false) {
            continue;
        }
        games.push(Game {
            launcher: Launcher::Epic,
            id: app,
            name,
            path: PathBuf::from(location),
            bytes: item
                .get("InstallSize")
                .and_then(|v| v.as_u64())
                .unwrap_or(0),
            last_played: None,
        });
    }
    games
}

// ----- Battle.net -----------------------------------------------------------

fn battle_net_games(entries: &[BlizzardEntry], config: Option<&Path>) -> Vec<Game> {
    let config = config.and_then(read_json);
    entries
        .iter()
        .map(|e| {
            let last_played = e.uid.as_ref().and_then(|uid| {
                let played = config.as_ref()?.get("Games")?.get(uid)?.get("LastPlayed")?;
                let seconds = played.as_str()?.parse::<i64>().ok()?;
                Some(seconds * 1000)
            });
            Game {
                launcher: Launcher::BattleNet,
                id: e.uid.clone().unwrap_or_else(|| e.name.clone()),
                name: e.name.clone(),
                path: e.install.clone(),
                bytes: 0,
                last_played,
            }
        })
        .collect()
}

/// The `--uid=` of a Blizzard uninstall command.
pub fn blizzard_uid(command: &str) -> Option<String> {
    let start = command.find("--uid=")? + "--uid=".len();
    let rest = &command[start..];
    let end = rest
        .find(|c: char| c.is_whitespace() || c == '"')
        .unwrap_or(rest.len());
    (end > 0).then(|| rest[..end].to_string())
}

// ----- CurseForge -----------------------------------------------------------

fn curseforge_instances(dir: &Path) -> Vec<Game> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut games = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(info) = read_json(&path.join("minecraftinstance.json")) else {
            continue;
        };
        let folder = entry.file_name().to_string_lossy().to_string();
        let name = info
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or(&folder)
            .to_string();
        let last_played = info
            .get("lastPlayed")
            .and_then(|v| v.as_str())
            .map(|s| iso_ms(s).filter(|&ms| ms > 0).unwrap_or(0));
        games.push(Game {
            launcher: Launcher::CurseForge,
            id: folder,
            name,
            path,
            bytes: 0,
            last_played,
        });
    }
    games
}

/// Milliseconds since 1970 of a time such as `2026-07-13T22:15:18.54Z`. Times before 1970, such
/// as CurseForge's `0001-01-01T00:00:00` for never, give a negative number.
pub fn iso_ms(text: &str) -> Option<i64> {
    let num = |range: std::ops::Range<usize>| text.get(range)?.parse::<i64>().ok();
    let (y, m, d) = (num(0..4)?, num(5..7)?, num(8..10)?);
    let (hh, mm, ss) = (
        num(11..13).unwrap_or(0),
        num(14..16).unwrap_or(0),
        num(17..19).unwrap_or(0),
    );
    // Days from civil, after Howard Hinnant.
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + doe - 719_468;
    Some(((days * 24 + hh) * 60 + mm) * 60_000 + ss * 1000)
}

fn read_json(path: &Path) -> Option<serde_json::Value> {
    let bytes = fs::read(path).ok()?;
    let text = String::from_utf8_lossy(&bytes);
    serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()
}

// ----- registry -------------------------------------------------------------

pub(crate) mod registry {
    use super::{BlizzardEntry, blizzard_uid};
    use std::path::PathBuf;
    use winreg::RegKey;
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};

    pub fn steam_path() -> Option<PathBuf> {
        let key = RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey(r"Software\Valve\Steam")
            .ok()?;
        let path: String = key.get_value("SteamPath").ok()?;
        Some(PathBuf::from(path.replace('/', "\\")))
    }

    pub fn blizzard_entries() -> Vec<BlizzardEntry> {
        let mut out = Vec::new();
        for root in [
            r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
            r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
        ] {
            let Ok(uninstall) = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(root) else {
                continue;
            };
            for name in uninstall.enum_keys().flatten() {
                let Ok(key) = uninstall.open_subkey(&name) else {
                    continue;
                };
                let text = |v: &str| key.get_value::<String, _>(v).ok();
                if text("Publisher").as_deref() != Some("Blizzard Entertainment") {
                    continue;
                }
                let command = text("UninstallString").unwrap_or_default();
                let uid = blizzard_uid(&command);
                // The launcher itself.
                if uid.is_none() || name.eq_ignore_ascii_case("Battle.net") {
                    continue;
                }
                let (Some(display), Some(install)) = (text("DisplayName"), text("InstallLocation"))
                else {
                    continue;
                };
                if !out.iter().any(|e: &BlizzardEntry| e.uid == uid) {
                    out.push(BlizzardEntry {
                        name: display,
                        install: PathBuf::from(install),
                        uid,
                    });
                }
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cleaners::common::testing::file;

    fn write(path: &Path, text: &str) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }

    #[test]
    fn reads_steam_libraries_and_manifests() {
        let dir = tempfile::tempdir().unwrap();
        let steam = dir.path().join("Steam");
        let other = dir.path().join("Library2");
        write(
            &steam.join(r"steamapps\libraryfolders.vdf"),
            &format!(
                "\"libraryfolders\" {{ \"0\" {{ \"path\" \"{}\" }} \"1\" {{ \"path\" \"{}\" }} }}",
                steam.display().to_string().replace('\\', "\\\\"),
                other.display().to_string().replace('\\', "\\\\"),
            ),
        );
        write(
            &steam.join(r"steamapps\appmanifest_105600.acf"),
            r#""AppState" { "appid" "105600" "name" "Terraria" "installdir" "Terraria" "LastPlayed" "1789328304" "SizeOnDisk" "803964902" }"#,
        );
        write(
            &steam.join(r"steamapps\appmanifest_228980.acf"),
            r#""AppState" { "appid" "228980" "name" "Steamworks Common Redistributables" "installdir" "Steamworks Shared" }"#,
        );
        write(
            &other.join(r"steamapps\appmanifest_70.acf"),
            r#""AppState" { "appid" "70" "name" "Half-Life" "installdir" "Half-Life" "LastPlayed" "0" "SizeOnDisk" "0" }"#,
        );
        file(&other, r"steamapps\common\Half-Life\hl.exe", 5);

        let games = list(&Sources {
            steam: Some(steam.clone()),
            ..Sources::default()
        });
        let summary: Vec<_> = games
            .iter()
            .map(|g| (g.id.as_str(), g.name.as_str(), g.bytes, g.last_played))
            .collect();
        assert_eq!(
            summary,
            [
                ("70", "Half-Life", 5, Some(0)),
                ("105600", "Terraria", 803_964_902, Some(1_789_328_304_000)),
            ]
        );
        assert_eq!(games[1].path, steam.join(r"steamapps\common\Terraria"));
    }

    #[test]
    fn reads_epic_manifests_without_add_ons() {
        let dir = tempfile::tempdir().unwrap();
        write(
            &dir.path().join("a.item"),
            r#"{"DisplayName":"Fortnite","InstallLocation":"D:\\Epic\\Fortnite","AppName":"Fortnite","InstallSize":1000,"bIsApplication":true}"#,
        );
        write(
            &dir.path().join("b.item"),
            r#"{"DisplayName":"Some DLC","InstallLocation":"D:\\Epic\\Fortnite","AppName":"Dlc","bIsApplication":false}"#,
        );
        write(&dir.path().join("notes.txt"), "x");
        let games = epic_games(dir.path());
        assert_eq!(games.len(), 1);
        assert_eq!((games[0].name.as_str(), games[0].bytes), ("Fortnite", 1000));
        assert_eq!(games[0].last_played, None);
    }

    #[test]
    fn reads_battle_net_last_played_by_uid() {
        let dir = tempfile::tempdir().unwrap();
        let config = dir.path().join("Battle.net.config");
        write(
            &config,
            "\u{feff}{\"Games\":{\"wow_classic\":{\"LastPlayed\":\"1764442609\"}}}",
        );
        let entries = [
            BlizzardEntry {
                name: "WoW Classic".into(),
                install: dir.path().join("wow"),
                uid: Some("wow_classic".into()),
            },
            BlizzardEntry {
                name: "Hearthstone".into(),
                install: dir.path().join("hs"),
                uid: Some("hs_beta".into()),
            },
        ];
        let games = battle_net_games(&entries, Some(&config));
        assert_eq!(games[0].last_played, Some(1_764_442_609_000));
        assert_eq!(games[1].last_played, None);
        assert_eq!(games[1].id, "hs_beta");
    }

    #[test]
    fn finds_the_uid_in_an_uninstall_command() {
        let command = r#""C:\ProgramData\Battle.net\Agent\Blizzard Uninstaller.exe" --lang=enUS --uid=hs_beta --displayname="Hearthstone""#;
        assert_eq!(blizzard_uid(command).as_deref(), Some("hs_beta"));
        assert_eq!(blizzard_uid("uninstall.exe"), None);
    }

    #[test]
    fn reads_curseforge_instances() {
        let dir = tempfile::tempdir().unwrap();
        write(
            &dir.path().join(r"cby\minecraftinstance.json"),
            "\u{feff}{\"name\":\"cby\",\"lastPlayed\":\"2026-07-13T22:15:18.54Z\"}",
        );
        file(dir.path(), r"cby\mods\a.jar", 7);
        write(
            &dir.path().join(r"fresh\minecraftinstance.json"),
            r#"{"name":"Fresh pack","lastPlayed":"0001-01-01T00:00:00"}"#,
        );
        fs::create_dir_all(dir.path().join("not-an-instance")).unwrap();
        let games = list(&Sources {
            curseforge_instances: Some(dir.path().to_path_buf()),
            ..Sources::default()
        });
        let summary: Vec<_> = games
            .iter()
            .map(|g| (g.name.as_str(), g.last_played))
            .collect();
        assert_eq!(
            summary,
            [("Fresh pack", Some(0)), ("cby", Some(1_783_980_918_000))]
        );
        assert!(games[1].bytes >= 7);
    }

    #[test]
    fn converts_iso_times() {
        assert_eq!(iso_ms("1970-01-01T00:00:00Z"), Some(0));
        assert_eq!(iso_ms("2026-07-13T22:15:18.54Z"), Some(1_783_980_918_000));
        assert!(iso_ms("0001-01-01T00:00:00").unwrap() < 0);
        assert_eq!(iso_ms("soon"), None);
    }
}

/// Live check against this computer's launchers: `cargo test -p ploof --lib -- --ignored --nocapture`.
/// Only reads.
#[cfg(test)]
mod live {
    #[test]
    #[ignore]
    fn list_this_computers_games() {
        let start = std::time::Instant::now();
        let games = super::list(&super::Sources::for_this_computer());
        for g in &games {
            println!(
                "{:?}\t{}\t{} MB\t{:?}",
                g.launcher,
                g.name,
                g.bytes / 1_048_576,
                g.last_played
            );
        }
        println!("{} games in {:?}", games.len(), start.elapsed());
    }
}
