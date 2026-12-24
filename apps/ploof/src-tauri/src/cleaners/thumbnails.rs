//! Explorer's thumbnail cache: the `thumbcache_*.db` files in
//! `%LOCALAPPDATA%\Microsoft\Windows\Explorer`. Explorer rebuilds them, and keeps some open, so
//! those are skipped.

use super::{Cleaner, Finding, Safety, ScanContext, common};

pub struct Thumbnails;

impl Cleaner for Thumbnails {
    fn id(&self) -> &'static str {
        "thumbnails"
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
        let explorer = local.join(r"Microsoft\Windows\Explorer");
        common::children_where(&explorer, |name| {
            let name = name.to_ascii_lowercase();
            name.starts_with("thumbcache_") && name.ends_with(".db")
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cleaners::common::testing::{file, relative};

    #[test]
    fn finds_only_the_thumbnail_databases() {
        let dir = tempfile::tempdir().unwrap();
        let explorer = dir.path().join(r"Microsoft\Windows\Explorer");
        file(&explorer, "thumbcache_256.db", 30);
        file(&explorer, "Thumbcache_IDX.DB", 2);
        file(&explorer, "iconcache_16.db", 5);
        file(&explorer, "ExplorerStartupLog.etl", 5);
        let ctx = ScanContext {
            local_app_data: Some(dir.path().into()),
            ..ScanContext::default()
        };
        let found = Thumbnails.scan(&ctx).unwrap();
        assert_eq!(
            relative(&explorer, &found),
            ["Thumbcache_IDX.DB", "thumbcache_256.db"]
        );
    }
}
