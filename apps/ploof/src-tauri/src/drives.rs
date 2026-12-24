//! The computer's fixed drives with their size and free space.

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Drive {
    /// The drive's root, such as `C:\`.
    pub root: String,
    pub total: u64,
    pub free: u64,
}

/// The fixed drives (not removable, network or optical drives).
#[cfg(windows)]
pub fn list() -> Vec<Drive> {
    use windows_sys::Win32::Storage::FileSystem::{
        GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives,
    };
    const DRIVE_FIXED: u32 = 3;

    let mask = unsafe { GetLogicalDrives() };
    let mut drives = Vec::new();
    for i in 0..26u32 {
        if mask & (1 << i) == 0 {
            continue;
        }
        let root = format!("{}:\\", char::from(b'A' + i as u8));
        let wide: Vec<u16> = root.encode_utf16().chain(Some(0)).collect();
        if unsafe { GetDriveTypeW(wide.as_ptr()) } != DRIVE_FIXED {
            continue;
        }
        let (mut available, mut total, mut free) = (0u64, 0u64, 0u64);
        let ok =
            unsafe { GetDiskFreeSpaceExW(wide.as_ptr(), &mut available, &mut total, &mut free) };
        if ok != 0 {
            drives.push(Drive {
                root,
                total,
                free: available,
            });
        }
    }
    drives
}

#[cfg(not(windows))]
pub fn list() -> Vec<Drive> {
    Vec::new()
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_system_drive_is_listed() {
        let system = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".into());
        let drives = super::list();
        let drive = drives
            .iter()
            .find(|d| d.root.eq_ignore_ascii_case(&format!("{system}\\")))
            .unwrap();
        assert!(drive.total > 0 && drive.free <= drive.total);
    }
}
