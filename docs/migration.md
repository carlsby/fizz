# Moving existing users to Fizz

How people who already run Noot or Bloop get moved over to the apps built from
this repository.

Last checked: 2026-12-24.

## Updaters today

Neither app uses Tauri's updater.

| App                | Identifier             | Version | `plugins.updater` | Updater crate / npm package | Public key |
| ------------------ | ---------------------- | ------- | ----------------- | --------------------------- | ---------- |
| Noot ("Noot next") | `se.carlsby.noot.next` | 2.1.1   | None              | None                        | None       |
| Bloop              | `se.carlsby.bloop`     | 0.1.0   | None              | None                        | None       |

Neither `tauri.conf.json` has a `plugins` section or
`bundle.createUpdaterArtifacts`, and neither `Cargo.toml` nor `package.json`
depends on `tauri-plugin-updater`.

## What this means

- There are no update endpoints to redirect and no existing update key to keep.
  Fizz can create one new update key pair for all apps (phase 7, after asking).
- Existing installations will not move over on their own. Users install the new
  version once, by hand or through the hub; after that the updater takes over.
- Installing over an existing installation works as long as the identifier is
  unchanged: Bloop keeps `se.carlsby.bloop`, and its data in
  `%APPDATA%\se.carlsby.bloop\` is picked up as before.
- Noot changes identifier from `se.carlsby.noot.next` to `se.carlsby.noot`
  (phase 3d). Its installer removes the old "Noot next" installation quietly
  (`src-tauri/windows/hooks.nsh`), without touching its data. On first start the
  app copies `%APPDATA%\se.carlsby.noot.next\` and the WebView2 localStorage from
  `%LOCALAPPDATA%\se.carlsby.noot.next\`, checks the copied database and renames
  the old data folder to `se.carlsby.noot.next.old` (`src-tauri/src/migrate.rs`).
  The hub (phase 6) has to recognise both installations.
- Noot 1.x (Electron, NeDB in `%APPDATA%\Noot\Noot_save`) is a separate app and
  keeps working. New Noot does not remove it. Its notes come over with
  **Settings → Import from the old Noot**, which can be run again without
  duplicates (`apps/noot/src/legacy.ts`).
- The "last version in the old repositories that points at Fizz" step in phase 10
  is not needed. A note at the top of the old READMEs ("Moved to carlsby/fizz") is
  enough.
