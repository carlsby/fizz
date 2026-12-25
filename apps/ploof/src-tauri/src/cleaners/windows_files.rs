//! Leftovers of Windows itself: downloaded updates, and the previous Windows kept in `Windows.old`
//! after an upgrade. Both belong to the system, so cleaning them needs administrator rights.

use super::{Cleaner, Finding, Safety, ScanContext, common};

/// Updates Windows Update has downloaded. Installed ones are not needed again.
pub struct WindowsUpdate;

impl Cleaner for WindowsUpdate {
    fn id(&self) -> &'static str {
        "windows-update"
    }
    fn safety(&self) -> Safety {
        Safety::Safe
    }
    fn skips_quarantine_by_default(&self) -> bool {
        true
    }
    fn needs_admin(&self) -> bool {
        true
    }
    fn scan(&self, ctx: &ScanContext) -> std::io::Result<Vec<Finding>> {
        let Some(windows) = &ctx.windows else {
            return Ok(Vec::new());
        };
        Ok(common::children(&windows.join(r"SoftwareDistribution\Download")).unwrap_or_default())
    }
}

/// The previous Windows installation, kept after an upgrade so it can be rolled back.
pub struct WindowsOld;

impl Cleaner for WindowsOld {
    fn id(&self) -> &'static str {
        "windows-old"
    }
    fn safety(&self) -> Safety {
        Safety::YouDecide
    }
    fn skips_quarantine_by_default(&self) -> bool {
        true
    }
    fn needs_admin(&self) -> bool {
        true
    }
    fn scan(&self, ctx: &ScanContext) -> std::io::Result<Vec<Finding>> {
        let Some(windows) = &ctx.windows else {
            return Ok(Vec::new());
        };
        // Windows.old sits next to the Windows folder, at the root of its drive.
        let Some(drive) = windows.parent() else {
            return Ok(Vec::new());
        };
        Ok(common::children(&drive.join("Windows.old")).unwrap_or_default())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cleaners::common::testing::{file, relative};

    #[test]
    fn finds_downloaded_updates_and_the_old_windows() {
        let dir = tempfile::tempdir().unwrap();
        let drive = dir.path();
        file(
            drive,
            r"Windows\SoftwareDistribution\Download\abc123\update.cab",
            7,
        );
        file(drive, r"Windows\SoftwareDistribution\DataStore\keep.edb", 1);
        file(drive, r"Windows.old\Windows\System32\old.dll", 5);
        file(drive, r"Windows.old\Users\me\old.txt", 2);
        let ctx = ScanContext {
            windows: Some(drive.join("Windows")),
            ..ScanContext::default()
        };

        let updates = WindowsUpdate.scan(&ctx).unwrap();
        assert_eq!(
            relative(drive, &updates),
            ["Windows/SoftwareDistribution/Download/abc123"]
        );
        assert_eq!(updates[0].bytes, 7);

        let mut old = relative(drive, &WindowsOld.scan(&ctx).unwrap());
        old.sort();
        assert_eq!(old, ["Windows.old/Users", "Windows.old/Windows"]);
    }

    #[test]
    fn finds_nothing_without_windows() {
        let ctx = ScanContext::default();
        assert!(WindowsUpdate.scan(&ctx).unwrap().is_empty());
        assert!(WindowsOld.scan(&ctx).unwrap().is_empty());
    }
}

#[cfg(test)]
mod live {
    use super::super::{recycle_bin::RecycleBin, shader_caches::ShaderCaches};
    use super::*;

    /// Scans this computer with the system cleaners and prints what they find. Reads only.
    #[test]
    #[ignore]
    fn scan_this_computer() {
        let ctx = ScanContext::for_this_computer();
        println!("recycle bins: {:?}", ctx.recycle_bins);
        let cleaners: [&dyn Cleaner; 4] = [&ShaderCaches, &RecycleBin, &WindowsUpdate, &WindowsOld];
        for cleaner in cleaners {
            match cleaner.scan(&ctx) {
                Ok(found) => {
                    let bytes: u64 = found.iter().map(|f| f.bytes).sum();
                    println!(
                        "{}: {} items, {} MB",
                        cleaner.id(),
                        found.len(),
                        bytes / 1_000_000
                    );
                    for f in found.iter().take(3) {
                        println!("  {} {:?} {:?}", f.path.display(), f.project, f.last_used);
                    }
                }
                Err(e) => println!("{}: {e}", cleaner.id()),
            }
        }
    }
}
