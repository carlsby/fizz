//! The recycle bin: on each drive, `$Recycle.Bin\<your SID>` holds a `$R…` file or folder for
//! everything you deleted and a small `$I…` record with its original path and when it was deleted.
//! Each `$R…` is a finding with its `$I…` as a companion, so the pair is always removed together.

use super::{Cleaner, Finding, Safety, ScanContext};
use crate::quarantine::size_of;
use std::fs;
use std::path::{Path, PathBuf};

pub struct RecycleBin;

impl Cleaner for RecycleBin {
    fn id(&self) -> &'static str {
        "recycle-bin"
    }
    fn safety(&self) -> Safety {
        Safety::CheckFirst
    }
    fn skips_quarantine_by_default(&self) -> bool {
        // The recycle bin is already a second chance.
        true
    }
    fn needs_admin(&self) -> bool {
        false
    }
    fn scan(&self, ctx: &ScanContext) -> std::io::Result<Vec<Finding>> {
        let mut found = Vec::new();
        for bin in &ctx.recycle_bins {
            let Ok(entries) = fs::read_dir(bin) else {
                continue;
            };
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                let Some(id) = name.strip_prefix("$R") else {
                    continue;
                };
                let record = bin.join(format!("$I{id}"));
                let info = fs::read(&record).ok().and_then(|b| parse_record(&b));
                let path = entry.path();
                found.push(Finding {
                    bytes: size_of(&path),
                    scan_root: bin.clone(),
                    project: info.as_ref().map(|i| i.original.clone()),
                    last_used: info.as_ref().map(|i| i.deleted_ms),
                    companions: if record.exists() {
                        vec![record]
                    } else {
                        Vec::new()
                    },
                    path,
                    ..Finding::default()
                });
            }
        }
        // The longest deleted first; records that cannot be read last.
        found.sort_by_key(|f| f.last_used.unwrap_or(i64::MAX));
        Ok(found)
    }
}

/// What a `$I…` record says about a deleted item.
#[derive(Debug, PartialEq)]
pub struct Record {
    pub original: PathBuf,
    pub deleted_ms: i64,
}

/// Reads a `$I…` record: version 1 (Windows Vista to 8) has a fixed 260-character path, version 2
/// (Windows 10 and later) gives the path's length first.
pub fn parse_record(bytes: &[u8]) -> Option<Record> {
    let u64_at = |at: usize| Some(u64::from_le_bytes(bytes.get(at..at + 8)?.try_into().ok()?));
    let version = u64_at(0)?;
    let filetime = u64_at(16)?;
    let text = match version {
        1 => bytes.get(24..24 + 520)?,
        2 => {
            let len = u32::from_le_bytes(bytes.get(24..28)?.try_into().ok()?) as usize;
            bytes.get(28..28 + len * 2)?
        }
        _ => return None,
    };
    let units: Vec<u16> = text
        .as_chunks::<2>()
        .0
        .iter()
        .map(|&c| u16::from_le_bytes(c))
        .collect();
    let end = units.iter().position(|&u| u == 0).unwrap_or(units.len());
    let original = PathBuf::from(String::from_utf16_lossy(&units[..end]));
    // FILETIME counts 100-nanosecond steps since 1601.
    let deleted_ms = (filetime / 10_000) as i64 - 11_644_473_600_000;
    Some(Record {
        original,
        deleted_ms,
    })
}

/// The recycle bin folders of the current user on the given drives. A drive's folder appears the
/// first time something there is deleted, so missing folders are kept and skipped when scanning.
pub fn bins_for(drives: &[PathBuf], sid: Option<&str>) -> Vec<PathBuf> {
    let Some(sid) = sid else { return Vec::new() };
    drives
        .iter()
        .map(|d| d.join("$Recycle.Bin").join(sid))
        .collect()
}

/// The current user's SID, found by matching the user profile in the registry's profile list.
pub fn current_sid(profile: &Path) -> Option<String> {
    use winreg::RegKey;
    use winreg::enums::HKEY_LOCAL_MACHINE;
    let list = RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(r"SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList")
        .ok()?;
    list.enum_keys().flatten().find(|sid| {
        list.open_subkey(sid)
            .and_then(|k| k.get_value::<String, _>("ProfileImagePath"))
            .is_ok_and(|p| Path::new(&p) == profile)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cleaners::common::testing::file;

    fn record_v2(path: &str, filetime: u64) -> Vec<u8> {
        let units: Vec<u16> = path.encode_utf16().chain([0]).collect();
        let mut b = Vec::new();
        b.extend(2u64.to_le_bytes());
        b.extend(1234u64.to_le_bytes());
        b.extend(filetime.to_le_bytes());
        b.extend((units.len() as u32).to_le_bytes());
        for u in units {
            b.extend(u.to_le_bytes());
        }
        b
    }

    #[test]
    fn reads_both_record_versions() {
        // 2026-01-01T00:00:00Z as FILETIME.
        let filetime = (1_767_225_600_000u64 + 11_644_473_600_000) * 10_000;
        let v2 = parse_record(&record_v2(r"C:\Users\me\notes.txt", filetime)).unwrap();
        assert_eq!(v2.original, PathBuf::from(r"C:\Users\me\notes.txt"));
        assert_eq!(v2.deleted_ms, 1_767_225_600_000);

        let mut v1 = Vec::new();
        v1.extend(1u64.to_le_bytes());
        v1.extend(0u64.to_le_bytes());
        v1.extend(filetime.to_le_bytes());
        let mut path: Vec<u8> = r"D:\old.doc"
            .encode_utf16()
            .flat_map(u16::to_le_bytes)
            .collect();
        path.resize(520, 0);
        v1.extend(path);
        assert_eq!(
            parse_record(&v1).unwrap().original,
            PathBuf::from(r"D:\old.doc")
        );

        assert_eq!(parse_record(&[9, 0, 0]), None);
    }

    #[test]
    fn pairs_each_item_with_its_record_oldest_first() {
        let dir = tempfile::tempdir().unwrap();
        let bin = dir.path().join(r"$Recycle.Bin\S-1-5-21-1");
        let older = (1_700_000_000_000u64 + 11_644_473_600_000) * 10_000;
        let newer = (1_760_000_000_000u64 + 11_644_473_600_000) * 10_000;
        file(&bin, r"$RAB12.txt", 10);
        fs::write(bin.join("$IAB12.txt"), record_v2(r"C:\a.txt", newer)).unwrap();
        file(&bin, r"$RCD34\inside.bin", 20);
        fs::write(bin.join("$ICD34"), record_v2(r"C:\Old folder", older)).unwrap();
        file(&bin, "desktop.ini", 1);

        let ctx = ScanContext {
            recycle_bins: vec![bin.clone()],
            ..ScanContext::default()
        };
        let found = RecycleBin.scan(&ctx).unwrap();
        assert_eq!(found.len(), 2);
        assert_eq!(found[0].path, bin.join("$RCD34"));
        assert_eq!(found[0].bytes, 20);
        assert_eq!(
            found[0].project.as_deref(),
            Some(Path::new(r"C:\Old folder"))
        );
        assert_eq!(found[0].companions, [bin.join("$ICD34")]);
        assert_eq!(found[1].last_used, Some(1_760_000_000_000));
    }

    #[test]
    fn has_a_bin_on_each_drive_for_the_sid() {
        let drives = [PathBuf::from(r"C:\"), PathBuf::from(r"D:\")];
        assert_eq!(
            bins_for(&drives, Some("S-1")),
            [
                PathBuf::from(r"C:\$Recycle.Bin\S-1"),
                PathBuf::from(r"D:\$Recycle.Bin\S-1")
            ]
        );
        assert!(bins_for(&drives, None).is_empty());
    }
}
