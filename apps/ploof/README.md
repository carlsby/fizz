[← Fizz](../../README.md)

<img src="public/ploof.svg" alt="Ploof" width="64" />

# Ploof

Ploof is a Windows app that frees up disk space: temp files and caches, developer leftovers, games and programs you no longer use, big files and duplicates. Nothing is deleted straight away. Everything goes to a quarantine first, which you can empty whenever you like, including right away. Everything runs on your own computer: there are no accounts and no telemetry.

The interface is in English and Swedish. See [Stack](#stack) for what it is built with.

> **Status:** Clean (temp files, browser caches, thumbnails, crash dumps, shader caches, the recycle bin, Windows Update downloads and `Windows.old`), quarantine, Developer and Games work today. The rest of this README describes what Ploof is meant to become, and doubles as the project's spec.

![Ploof's Clean view in dark mode](docs/screenshot.png)

## Features

| Area          | Tools                                                                                                                                                                                                                                                                                  |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Overview**  | Disk usage per drive, a one-click **Quick Clean** of everything marked safe, and a history of how much space has been freed over time.                                                                                                                                                 |
| **Clean**     | Temp folders, crash dumps, logs, thumbnail cache, browser caches (Chrome, Edge, Firefox), old Windows Update files, Delivery Optimization, `Windows.old`, GPU shader caches (NVIDIA, AMD, DirectX) and the Recycle Bin.                                                                |
| **Developer** | Old `node_modules`, Rust `target`, Unity `Library` and other build folders, sorted by when the project was last touched. Package caches (npm, Cargo, Gradle, NuGet, Expo, pip), old JDK and .NET SDK versions, Android emulator images, and compacting WSL and Docker disks (`.vhdx`). |
| **Games**     | Installed games from Steam, Epic, Battle.net and CurseForge with size and last played. Old mod packs, and recorded clips and screenshots.                                                                                                                                              |
| **Programs**  | Every installed program with size and last used, uninstall from inside Ploof, and leftovers in AppData after programs that are already gone.                                                                                                                                           |
| **Files**     | Disk map (treemap), largest files, duplicates, old files in Downloads and empty folders.                                                                                                                                                                                               |
| **System**    | Startup programs with an on/off switch, space used by restore points and the hibernation file, and drive health (SMART).                                                                                                                                                               |
| **Shell**     | Tabs, command palette (`Ctrl+K`), tray icon, settings. Same layout as Bloop.                                                                                                                                                                                                           |

### Quarantine

Ploof never deletes a file directly from where it lies. A clean moves the files into a quarantine folder on the same drive, which is instant because the files are moved, not copied.

- Quarantine **does not free any space until it is emptied**. The status bar always shows how much is in quarantine, with an **Empty now** button next to it.
- You can empty everything, a single clean or individual files, and restore anything that is still there.
- **Keep for:** immediately, 7 days, 30 days, or until the quarantine reaches a size you choose. Expired items are removed at start-up and once an hour while Ploof runs.
- Categories that rebuild themselves (temp, caches, shader caches) can skip quarantine. This is on by default and can be turned off per category.
- Every clean is logged with the files, sizes and original paths, so the log shows what was removed even after the quarantine is emptied.

### Safety

- **Preview first.** Every clean shows what will be moved and how much it frees before anything happens.
- **Every category explains itself:** what it contains, what happens if it is removed, and a safety level (_safe_, _check first_, _you decide_). Only _safe_ categories are included in Quick Clean.
- **Protected folders** are never touched. System folders, the user profile root and Ploof's own data folder are protected from the start, and you can add your own.
- Files that are in use are skipped and reported, never forced.
- **Administrator rights** are needed only for system-wide caches and fast scanning. Ploof runs as a normal user and asks for elevation only for those tasks.

### Scanning

- **Normal scan:** parallel directory walk in Rust. Works everywhere, no administrator rights needed.
- **Fast scan:** reads the NTFS file table (MFT) directly through the USN journal (`FSCTL_ENUM_USN_DATA`), like WizTree. A full drive takes seconds. Needs administrator rights and an NTFS drive.
- **Duplicates** are grouped by size first, then by a quick hash of the first and last 64 KB, then by a full BLAKE3 hash. Only files that match on all three are shown.
- **Last used** is based on last-modified times and Windows Prefetch data, not on last-access times, because Windows often does not update those.

### Automation

- Scheduled scan (daily or weekly) with a summary notification.
- A notification when a drive is almost full, with a threshold you choose.
- Optional automatic clean of _safe_ categories on a schedule.

### Language

You choose English or Swedish under Settings → Language, or search "language" / "språk" in the command palette. **System** follows the Windows display language.

## Your data

Ploof keeps its data in `%APPDATA%\se.carlsby.ploof\` (`ploof.db`). Quarantine folders are named `.ploof-quarantine` at the root of each drive. Settings → History & data can open, export, import or reset it.

## Security and privacy

- **No shell string building.** Programs (uninstallers, `wsl`, `diskpart` for `.vhdx` compaction) are started with argument vectors. Uninstall commands from the registry are parsed and shown before they run.
- **One way to remove files.** Everything goes through `quarantine.rs` and `protect.rs`. Paths are canonicalised before they are checked, so links and junctions cannot lead outside a scanned folder.
- **Elevation.** Scanning never needs administrator rights. Cleaning Windows' own folders does: Ploof then offers to restart as administrator, and Windows asks first. The plan is a small helper process that accepts a fixed set of commands, so the rest of Ploof never has to run elevated.
- **Local-first.** No accounts or telemetry. The only network request is the update check, which you can turn off in Settings. Game and program names come from the local launchers and the registry.

## Limitations

- **Fast scan** needs administrator rights and only works on NTFS. Other drives (exFAT, network drives) use the normal scan.
- **Last used** for programs depends on Windows Prefetch, which may be turned off, especially on some SSD setups. Ploof then falls back to last-modified times and says so.
- **Game libraries** are read from each launcher's own files. A launcher that changes its format may need an update to Ploof.
- **Compacting `.vhdx` disks** needs WSL and Docker to be shut down first. Ploof asks before shutting them down.
- **Quarantine on a full drive:** moving files on the same drive needs no extra space, but files on a drive without room for the quarantine index are deleted after confirmation instead.

## Development

See [Development](../../docs/development.md) for requirements, commands and tests. What is special about Ploof:

```powershell
npm run dev -w apps/ploof                            # run the app with hot reload
cargo test -p ploof --lib                            # Rust unit tests, run against temporary folders
cargo test -p ploof --lib -- --ignored --nocapture   # live checks against the real disk and OS (MFT scan, Prefetch, registry)
```

Rust tests never touch real user folders. Every cleaner is tested against a fake folder tree built in a temporary directory.

### Architecture

```
src/                      React frontend
  app/                    Shell: title bar, sidebar, tabs, palette, status bar (quarantine size), tray, theme, shortcuts
  components/             UI of its own (Treemap, SizeBar, PreviewList, SafetyBadge, ConfirmClean)
  features/<area>/        One folder per area (overview, clean, developer, games, programs, files, system, quarantine, settings)
  i18n/                   t("English text") and the Swedish dictionary (sv.ts)
  hooks/                  useScan (streamed scan progress); useTabState and useHistory come from @fizz/hooks
  lib/ipc.ts              Typed wrappers for every Rust command; keep in sync with src-tauri
  lib/format.ts           Sizes, dates and "last used" texts
  stores/                 settings, workspace (tabs/sidebar), scans, quarantine, toasts
  cleaners/registry.tsx   Cleaner definitions shown in the UI; add new cleaners here

src-tauri/src/            Rust backend
  scan/                   walk (parallel directory walk), mft (fast NTFS scan), treemap, duplicates (BLAKE3)
  cleaners/               One module per cleaner, each implementing the Cleaner trait
    temp.rs, browsers.rs, thumbnails.rs, crash_dumps.rs, shader_caches.rs, recycle_bin.rs
    windows_files.rs      Windows Update downloads and Windows.old
    build_folders.rs      node_modules, target, Library and other build folders
    package_caches.rs     npm, NuGet, pip, Cargo and Gradle caches
    game_files.rs         Mod packs and game captures
  games/                  Steam, Epic, Battle.net and CurseForge libraries
  admin.rs                Checks for administrator rights and restarts Ploof elevated
  programs/               installed (registry), last_used (Prefetch), uninstall, leftovers (AppData)
  system/                 startup (Run keys, Startup folder, Task Scheduler), restore_points, hibernation, smart
  quarantine.rs           Move in, restore, empty, expiry, same-drive quarantine folders
  protect.rs              Protected paths; every move goes through here
  elevate.rs              Starts an elevated helper for tasks that need administrator rights
  schedule.rs             Scheduled scans and low-disk notifications
  db.rs                   SQLite (through fizz-core): kv (UI state), clean log, quarantine index, export/import
```

The shell, storage and other shared parts come from `packages/` and `crates/`. See [Development](../../docs/development.md#shared-code).

### The Cleaner trait

Each cleaner in `src-tauri/src/cleaners/` implements:

```rust
pub trait Cleaner {
    fn id(&self) -> &'static str;
    fn safety(&self) -> Safety;                  // Safe, CheckFirst, YouDecide
    fn skips_quarantine_by_default(&self) -> bool;
    fn needs_admin(&self) -> bool;
    fn scan(&self, ctx: &ScanContext) -> Result<Vec<Finding>>; // never changes anything
}
```

Cleaners only find files. Moving, quarantining and deleting is done in one place (`quarantine.rs`), and every path is checked by `protect.rs` first, so a bug in a cleaner can at worst find too much, never remove something on its own.

### Adding a cleaner

1. Create `src-tauri/src/cleaners/my_cleaner.rs` implementing `Cleaner`, and register it in `cleaners/mod.rs`.
2. Add a test that builds a fake folder tree in a temporary directory and checks exactly what `scan` returns.
3. Add the UI entry to `src/cleaners/registry.tsx`: name, description, what happens if it is removed, and an icon.
4. Wrap visible text in `t("…")` and add the Swedish text to `src/i18n/sv.ts`. The test suite fails if one is missing.

## Stack

|                                                                                                     |                               | Used for                                                                                                           |
| --------------------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| <img src="https://cdn.simpleicons.org/tauri" width="20" alt="" />                                   | **Tauri 2**                   | Turns the web interface into a Windows app: window, the bridge to Rust, notifications, tray icon and the installer |
| <img src="https://cdn.simpleicons.org/rust/CE422B" width="20" alt="" />                             | **Rust**                      | Everything that touches the disk and the system: scanning, cleaners, quarantine, programs, startup items, database |
| <img src="https://cdn.simpleicons.org/react" width="20" alt="" />                                   | **React**                     | The interface: overview, cleaners, disk map, quarantine and settings                                               |
| <img src="https://cdn.simpleicons.org/typescript" width="20" alt="" />                              | **TypeScript**                | The language the interface is written in                                                                           |
| <img src="https://cdn.simpleicons.org/vite" width="20" alt="" />                                    | **Vite**                      | Builds the interface, with hot reload during development                                                           |
| <img src="https://cdn.simpleicons.org/tailwindcss" width="20" alt="" />                             | **Tailwind CSS**              | Styling, light and dark theme                                                                                      |
| <img src="https://raw.githubusercontent.com/pmndrs/zustand/main/docs/bear.jpg" width="20" alt="" /> | **Zustand**                   | App state while it runs: settings, open tabs, scans in progress                                                    |
| <img src="https://cdn.simpleicons.org/sqlite" width="20" alt="" />                                  | **SQLite**                    | Keeps settings, the clean log, the quarantine index and history between restarts                                   |
|                                                                                                     | **jwalk, windows-rs, BLAKE3** | Parallel directory walk, Windows APIs (MFT, registry, Recycle Bin, SMART) and duplicate hashing                    |
| <img src="https://cdn.simpleicons.org/lucide" width="20" alt="" />                                  | **Lucide**                    | The icons                                                                                                          |
