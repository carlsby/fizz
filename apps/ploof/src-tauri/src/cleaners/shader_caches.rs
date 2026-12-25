//! Shader caches: compiled shaders that graphics drivers, DirectX and Steam keep so games load
//! faster. They are built again the next time a game needs them.

use super::{Cleaner, Finding, Safety, ScanContext, common};
use std::path::PathBuf;

pub struct ShaderCaches;

impl ShaderCaches {
    /// Each cache folder with who made it.
    fn caches(ctx: &ScanContext) -> Vec<(&'static str, PathBuf)> {
        let mut caches = Vec::new();
        if let Some(local) = &ctx.local_app_data {
            for (kind, path) in [
                ("NVIDIA", r"NVIDIA\DXCache"),
                ("NVIDIA", r"NVIDIA\GLCache"),
                ("NVIDIA", r"NVIDIA Corporation\NV_Cache"),
                ("DirectX", "D3DSCache"),
                ("AMD", r"AMD\DxCache"),
                ("AMD", r"AMD\DxcCache"),
                ("AMD", r"AMD\VkCache"),
                ("AMD", r"AMD\GLCache"),
                ("Intel", r"Intel\ShaderCache"),
            ] {
                caches.push((kind, local.join(path)));
            }
        }
        if let Some(profile) = &ctx.user_profile {
            caches.push((
                "NVIDIA",
                profile.join(r"AppData\LocalLow\NVIDIA\PerDriverVersion\DXCache"),
            ));
        }
        if let Some(steam) = &ctx.steam {
            caches.push(("Steam", steam.join(r"steamapps\shadercache")));
        }
        caches
    }
}

impl Cleaner for ShaderCaches {
    fn id(&self) -> &'static str {
        "shader-caches"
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
        let mut found = Vec::new();
        let caches = Self::caches(ctx);
        let total = caches.len();
        for (i, (kind, folder)) in caches.into_iter().enumerate() {
            ctx.progress.report(i, Some(total));
            // A cache folder that cannot be read is skipped rather than failing the whole scan.
            for mut finding in common::children(&folder).unwrap_or_default() {
                finding.kind = Some(kind.to_string());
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
    fn finds_driver_directx_and_steam_caches() {
        let dir = tempfile::tempdir().unwrap();
        let profile = dir.path().join("me");
        let local = profile.join(r"AppData\Local");
        let steam = dir.path().join("Steam");
        file(&local, r"NVIDIA\DXCache\a.toc", 5);
        file(&local, r"NVIDIA\Settings\keep.json", 1);
        file(&local, r"D3DSCache\0123\b.idx", 3);
        file(&local, r"AMD\VkCache\c.bin", 2);
        file(
            &profile,
            r"AppData\LocalLow\NVIDIA\PerDriverVersion\DXCache\d.bin",
            4,
        );
        file(
            &steam,
            r"steamapps\shadercache\105600\fozpipelinesv6\e.foz",
            6,
        );
        file(&steam, r"steamapps\common\Terraria\keep.exe", 1);

        let ctx = ScanContext {
            user_profile: Some(profile.clone()),
            local_app_data: Some(local),
            steam: Some(steam),
            ..ScanContext::default()
        };
        let found = ShaderCaches.scan(&ctx).unwrap();
        let mut paths = relative(dir.path(), &found);
        paths.sort();
        assert_eq!(
            paths,
            [
                "Steam/steamapps/shadercache/105600",
                "me/AppData/Local/AMD/VkCache/c.bin",
                "me/AppData/Local/D3DSCache/0123",
                "me/AppData/Local/NVIDIA/DXCache/a.toc",
                "me/AppData/LocalLow/NVIDIA/PerDriverVersion/DXCache/d.bin",
            ]
        );
        assert_eq!(
            found.iter().map(|f| f.bytes).sum::<u64>(),
            5 + 3 + 2 + 4 + 6
        );
        let steam_kind = found.iter().find(|f| f.path.ends_with("105600")).unwrap();
        assert_eq!(steam_kind.kind.as_deref(), Some("Steam"));
    }
}
