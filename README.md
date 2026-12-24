<img src="public/fizz.svg" alt="Fizz" width="64" />

# Fizz

Fizz is a small suite of open source Windows apps. Download the Fizz hub, pick the apps you want, and Fizz installs and updates them for you. Every app also works on its own. Everything runs on your own computer: there are no accounts and no telemetry.

The interfaces are in English and Swedish. See [Stack](#stack) for what they are built with.

> **Status:** planned. Noot and Bloop exist as separate repositories today and move in here. Ploof and the hub are new.

## Apps

|                                                             | App       | What it does                                                                                                                                |
| ----------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="apps/noot/public/noot.svg" width="32" alt="" />   | **Noot**  | A quiet, local-first notes app with folders, checklists and Markdown.                                                                       |
| <img src="apps/bloop/public/bloop.svg" width="32" alt="" /> | **Bloop** | DNS and WHOIS lookups, network devices, a terminal and everyday developer tools.                                                            |
| <img src="apps/ploof/public/ploof.svg" width="32" alt="" /> | **Ploof** | Frees up disk space: temp files, caches, developer leftovers, unused programs and games, with a quarantine you can empty whenever you like. |

Each app has its own README in `apps/<name>/`.

## The hub

- **Pick your apps.** Install, update or remove each app with one click. Nothing is installed that you did not choose.
- **Updates** are checked at start-up and once a day. Each app can also update itself if you never open the hub.
- **One place for settings** shared by every app: language, light or dark theme, text size.
- **Search everything** with `Ctrl+K`: start an app, open a Noot note, run a Bloop tool or start a Ploof scan.
- **Uninstalling the hub** leaves your apps and their data alone, unless you choose otherwise.

## Installing

Download `Fizz-setup.exe` from the [latest release](../../releases/latest) and run it.

Fizz is not code-signed, so Windows shows **"Windows protected your PC"** the first time. Click **More info**, then **Run anyway**. This happens once: the hub downloads the apps itself, so they open without the warning.

On computers with **Smart App Control** turned on, Windows may block unsigned apps completely. In that case you can build Fizz from source (see [Development](#development)).

### Checking a download

Every release has a SHA-256 checksum and a GitHub build attestation, so you can check that a file is unchanged and was built from this repository:

```powershell
Get-FileHash .\Fizz-setup.exe -Algorithm SHA256          # compare with SHA256SUMS.txt in the release
gh attestation verify .\Fizz-setup.exe --repo carlsby/fizz
```

The hub does both checks automatically before it installs or updates an app, and updates are also signed with Fizz's own update key.

## Development

Requirements: Windows 10/11, Rust (MSVC toolchain), Visual Studio C++ build tools, Node.js 20+, WebView2.

```powershell
npm install                          # installs every app and package (npm workspaces)
npm run dev -w apps/ploof            # run one app with hot reload
npm run dev -w apps/hub              # run the hub
npm run build -w apps/bloop          # release build + NSIS installer for one app
npm run build:all                    # build everything
```

Tests:

```powershell
npm test                             # every frontend test (vitest), including missing Swedish translations
npm run typecheck
cargo test --workspace               # every Rust test
cargo test -p ploof --lib            # one crate
```

> On Windows, run `npm test` from a shell whose current directory uses an upper-case drive letter (`C:\…`). A lower-case `c:\` makes Vitest load two copies of itself.

## Repository structure

```
fizz/
  apps/
    hub/                  The Fizz hub: app list, installer, updater, shared settings, global search
    noot/                 src/ (React) and src-tauri/ (Rust) for each app
    bloop/
    ploof/
  crates/                 Shared Rust
    fizz-core/            SQLite (kv, history, export/import), settings, logging, paths under %APPDATA%
    fizz-shell/           Shared Tauri commands: app info, open links, file dialogs, Windows Terminal font
    fizz-update/          Manifest, download, checksum and attestation checks, install and uninstall
  packages/               Shared frontend
    ui/                   Shell (title bar, sidebar, tabs, status bar), command palette, context menus, toasts, tooltips
    theme/                Tailwind preset, colours, light and dark theme, app accent colours
    i18n/                 t("English text"), language switching and shared Swedish texts
    hooks/                useTabState, useHistory, useProcess
  public/                 Fizz icon and screenshots
  manifest/               apps.json, written by CI on every release and read by the hub
  .github/workflows/      CI, per-app releases, attestations
  Cargo.toml              Cargo workspace
  package.json            npm workspaces
```

Each app keeps its own icon, accent colour and data folder (`%APPDATA%\se.carlsby.<app>\`), so moving into Fizz does not touch anyone's existing notes, history or settings.

### Shared code

- **Put something in `crates/` or `packages/`** when two apps need it. Keep it in the app until then.
- Shared code must not know which app it runs in. Apps pass in their name, accent colour and data folder.
- A change to shared code runs the tests for every app that uses it.

## Releases

Each app is released on its own, with a tag per app:

```
noot-v2.1.0
bloop-v1.4.0
ploof-v0.1.0
hub-v1.0.0
```

A tag starts a GitHub Actions workflow that:

1. builds the app's NSIS installer,
2. signs the update with Fizz's update key (Tauri updater),
3. creates a GitHub release with the installer, `SHA256SUMS.txt` and a build attestation,
4. updates `manifest/apps.json` with the new version, download link and checksum.

Pull requests build and test only the apps and packages they change. Versions follow [semantic versioning](https://semver.org).

## Adding an app

1. Create `apps/<name>/` with the same layout as the others (`src/`, `src-tauri/`, `public/<name>.svg`).
2. Use `packages/ui` for the shell and `crates/fizz-core` for storage, so the app looks and behaves like the rest.
3. Pick an accent colour in `packages/theme` and draw the icon in the same style: a rounded square (`rx="33"`), a white lowercase letter and a small light dot in the top right corner.
4. Add the app to `manifest/apps.json` and to the release workflow.
5. Wrap visible text in `t("…")` and add the Swedish text. The test suite fails if one is missing.

## Security and privacy

- **No accounts, no telemetry.** The hub contacts GitHub only to check for and download updates. You can turn automatic checks off.
- **Every download is checked** against the checksum in the manifest and the update signature before anything is installed. A file that fails is deleted and reported.
- **The update key** is kept as a GitHub Actions secret and is never in the repository.
- **Per-app rules** stay in each app's README, for example how Bloop starts programs and how Ploof removes files.

## Contributing

Issues and pull requests are welcome. Label issues with the app they concern (`noot`, `bloop`, `ploof`, `hub`, `shared`).

## Stack

|                                                                           |                    | Used for                                                                                                    |
| ------------------------------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------- |
| <img src="https://cdn.simpleicons.org/tauri" width="20" alt="" />         | **Tauri 2**        | Turns each web interface into a Windows app: windows, the bridge to Rust, signed updates and the installers |
| <img src="https://cdn.simpleicons.org/rust/CE422B" width="20" alt="" />   | **Rust**           | Everything that touches the computer, the disk and the network, in a shared Cargo workspace                 |
| <img src="https://cdn.simpleicons.org/react" width="20" alt="" />         | **React**          | Every interface, with a shared shell and components                                                         |
| <img src="https://cdn.simpleicons.org/typescript" width="20" alt="" />    | **TypeScript**     | The language every interface is written in, in strict mode                                                  |
| <img src="https://cdn.simpleicons.org/vite" width="20" alt="" />          | **Vite**           | Builds the interfaces, with hot reload during development                                                   |
| <img src="https://cdn.simpleicons.org/tailwindcss" width="20" alt="" />   | **Tailwind CSS**   | Styling through a shared preset, light and dark theme                                                       |
| <img src="https://cdn.simpleicons.org/sqlite" width="20" alt="" />        | **SQLite**         | Each app's settings and data, stored on your computer                                                       |
| <img src="https://cdn.simpleicons.org/githubactions" width="20" alt="" /> | **GitHub Actions** | Builds, tests, releases, checksums and attestations                                                         |

## License

[MIT](LICENSE). Every app, crate and package in this repository is under the same license.
