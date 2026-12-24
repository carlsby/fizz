//! Crash dumps programs leave in `%LOCALAPPDATA%\CrashDumps`.

use super::{Cleaner, Finding, Safety, ScanContext, common};

pub struct CrashDumps;

impl Cleaner for CrashDumps {
    fn id(&self) -> &'static str {
        "crash-dumps"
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
        match &ctx.local_app_data {
            Some(local) => common::children(&local.join("CrashDumps")),
            None => Ok(Vec::new()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cleaners::common::testing::{file, relative};

    #[test]
    fn finds_the_dumps_in_crash_dumps() {
        let dir = tempfile::tempdir().unwrap();
        file(dir.path(), "CrashDumps/game.exe.1234.dmp", 100);
        file(dir.path(), "CrashDumps/app.exe.99.dmp", 50);
        file(dir.path(), "Other/keep.dmp", 1);
        let ctx = ScanContext {
            local_app_data: Some(dir.path().into()),
            ..ScanContext::default()
        };
        let found = CrashDumps.scan(&ctx).unwrap();
        let root = dir.path().join("CrashDumps");
        assert_eq!(
            relative(&root, &found),
            ["app.exe.99.dmp", "game.exe.1234.dmp"]
        );
        assert_eq!(found.iter().map(|f| f.bytes).sum::<u64>(), 150);
    }
}
