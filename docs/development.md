# Development

[← Fizz](../README.md)

## Requirements

Windows 10 or 11 with:

- [Node.js](https://nodejs.org) 24 or later
- [Rust](https://rustup.rs), stable, with the MSVC toolchain. `rust-toolchain.toml` picks the version
- Visual Studio C++ Build Tools and the Windows SDK
- WebView2 (included in Windows 11)

## Commands

Run everything from the root of the repository.

```powershell
npm install                       # installs every app and package (npm workspaces)
npm run dev -w apps/noot          # runs one app with hot reload
npm run build -w apps/bloop       # release build and NSIS installer for one app
npm run build:all                 # builds every app
```

Installers end up in `target/release/bundle/nsis/`. Noot also has a browser preview, `npm run dev:web -w apps/noot`, at `http://127.0.0.1:1420`.

## Tests

```powershell
npm test                          # every frontend test (Vitest), including missing Swedish translations
npm run typecheck                 # TypeScript, strict mode, every workspace
npm run lint                      # ESLint
npm run format:check              # Prettier
cargo test --workspace            # every Rust test
cargo test -p bloop --lib         # one crate
```

Bloop has live checks against the real network and operating system, which are skipped by default: `cargo test -p bloop --lib -- --ignored --nocapture`.

> On Windows, run `npm test` from a shell whose current directory uses an upper-case drive letter (`C:\…`). A lower-case `c:\` makes Vitest load two copies of itself, and every suite fails with "Cannot read properties of undefined (reading 'config')".

CI runs all of the above on a Windows runner, with the frontend and Rust checks side by side. A pull request skips what it cannot affect: one that changes only documentation runs just the link check, and one without Rust changes skips `cargo test`. Every push to main runs everything.

## Repository layout

```
apps/
  noot/               src/ (React) and src-tauri/ (Rust) for each app
  bloop/
  ploof/
crates/               Shared Rust
  fizz-core/          SQLite storage: key/value state and history
  fizz-shell/         Shared Tauri helpers: opening links safely
packages/             Shared frontend
  i18n/               t("English text"), language choice and a test helper for missing texts
  theme/              Light and dark colours for Tailwind, and each app's logo colour
  hooks/              fizz-core's storage calls, useHistory, useTabState and useUpdate
  ui/                 Shared React components: toasts, the update button and small helpers
docs/                 This documentation
installer/            Fizz-setup.exe (NSIS script and icon)
public/               The Fizz icon
.github/              CI, the release workflow and Dependabot
```

Each app keeps its own identifier and data folder, `%APPDATA%\se.carlsby.<app>\`, so moving into Fizz does not touch anyone's notes, history or settings.

## Shared code

- **Put something in `crates/` or `packages/`** when two apps need it. Keep it in the app until then.
- Shared code must not know which app it runs in. The app passes in its own data folder, tables, store or settings.
- Shared Rust does not register Tauri commands itself. Each app wraps it in its own commands, under the same names in every app.
- A change to shared code runs the tests of every app, since CI tests the whole repository.

## Translations

Every visible text goes through `t("English text")`, and each app has a Swedish dictionary in `src/i18n/sv.ts`. A test fails if a text has no Swedish translation, or if the translation drops a `{placeholder}`. Error messages from Rust are in English and are translated in the interface.

## More

- [Adding an app](adding-an-app.md)
- [Releases](releases.md)
- [Commits](commits.md)
- [Licenses](licenses.md) of the code and resources the apps use
- [Moving existing users](migration.md) from earlier versions of Noot and Bloop
