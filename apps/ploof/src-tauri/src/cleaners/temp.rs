//! The user's temp folder (`%TEMP%`): everything in it, but not the folder itself.

use super::{Cleaner, Finding, Safety, ScanContext, common};

pub struct Temp;

impl Cleaner for Temp {
    fn id(&self) -> &'static str {
        "temp"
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
        match &ctx.temp {
            Some(temp) => common::children(temp),
            None => Ok(Vec::new()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cleaners::common::testing::{file, relative};

    #[test]
    fn finds_everything_in_the_temp_folder_but_not_the_folder() {
        let dir = tempfile::tempdir().unwrap();
        let temp = dir.path().join("Temp");
        file(&temp, "a.tmp", 10);
        file(&temp, "setup/b.cab", 5);
        file(dir.path(), "next-to-temp.txt", 1);
        let ctx = ScanContext {
            temp: Some(temp.clone()),
            ..ScanContext::default()
        };
        let found = Temp.scan(&ctx).unwrap();
        assert_eq!(relative(&temp, &found), ["a.tmp", "setup"]);
        assert_eq!(found.iter().map(|f| f.bytes).sum::<u64>(), 15);
        assert!(found.iter().all(|f| f.scan_root == temp));
    }

    #[test]
    fn a_missing_temp_folder_has_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let ctx = ScanContext {
            temp: Some(dir.path().join("gone")),
            ..ScanContext::default()
        };
        assert!(Temp.scan(&ctx).unwrap().is_empty());
        assert!(Temp.scan(&ScanContext::default()).unwrap().is_empty());
    }
}
