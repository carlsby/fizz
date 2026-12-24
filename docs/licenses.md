# Licenses

Fizz is released under the [MIT License](../LICENSE). This page lists the
third-party code and resources the apps ship or use, and checks that every one
of them is open source and compatible with MIT. That keeps the door open for
free code signing through SignPath Foundation.

Last checked: 2026-12-24, against the Noot (`carlsby/noot`, `main`) and Bloop
working copies before they were moved into this repository.

## Summary

Nothing found conflicts with MIT. There is no closed-source code, no
copyleft code that is linked in a way that would affect Fizz's own license,
and nothing is loaded from a CDN at run time.

## Resources shipped with the apps

| What                                                   | Used by     | License     | Notes                                                                                |
| ------------------------------------------------------ | ----------- | ----------- | ------------------------------------------------------------------------------------ |
| App icons (`public/*.svg`, `src-tauri/icons/*`)        | Noot, Bloop | Own work    | Drawn for the apps.                                                                  |
| Inter (`@fontsource-variable/inter`)                   | Bloop       | SIL OFL 1.1 | Bundled font. OFL allows bundling with MIT software; the font keeps its own license. |
| JetBrains Mono (`@fontsource-variable/jetbrains-mono`) | Bloop       | SIL OFL 1.1 | As above.                                                                            |
| Fira Code (`@fontsource-variable/fira-code`)           | Bloop       | SIL OFL 1.1 | As above.                                                                            |
| IBM Plex Mono (`@fontsource/ibm-plex-mono`)            | Bloop       | SIL OFL 1.1 | As above.                                                                            |
| Monaco editor (`monaco-editor`)                        | Bloop       | MIT         | Bundled, not loaded from a CDN.                                                      |

Noot uses the system font stack and bundles no fonts.

## Downloaded at run time (not bundled)

| What                                          | Used by                  | License                | Notes                                                                                                                                                   |
| --------------------------------------------- | ------------------------ | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wireshark `manuf` file (IEEE MAC vendor list) | Bloop, network discovery | Wireshark project data | Downloaded once on demand and cached in the app's data folder. It is not part of the installer or the repository, so it does not affect Fizz's license. |

## npm dependencies

All packages installed in `node_modules` (direct and transitive, including
build tools) were checked by their `license` field.

| License                                         | Noot | Bloop | Compatible                              |
| ----------------------------------------------- | ---: | ----: | --------------------------------------- |
| MIT                                             |  157 |    68 | Yes                                     |
| ISC                                             |    7 |     2 | Yes                                     |
| Apache-2.0 / Apache-2.0 OR MIT                  |    4 |    10 | Yes                                     |
| BSD-2-Clause, BSD-3-Clause, 0BSD, BlueOak-1.0.0 |    2 |     3 | Yes                                     |
| MPL-2.0 / MPL-2.0 OR Apache-2.0                 |    0 |     4 | Yes, see below                          |
| SIL OFL 1.1 (fonts)                             |    0 |     4 | Yes, see above                          |
| CC-BY-4.0 (`caniuse-lite`)                      |    1 |     0 | Yes. Build-time data only, not shipped. |

- `dompurify` is dual-licensed MPL-2.0 OR Apache-2.0; Fizz uses it under Apache-2.0.
- `lightningcss` (MPL-2.0) is a build tool used by Tailwind. It is not shipped
  in the app.

## Cargo dependencies

All crates in each app's `Cargo.lock` were checked with `cargo metadata`.
Almost all are MIT, Apache-2.0 or both. The others:

| License                                       | Crates                                                                   | Compatible                                                                                                   |
| --------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Unicode-3.0                                   | `icu_*`, `litemap`, `tinystr`, `writeable`, `yoke` and others            | Yes, permissive.                                                                                             |
| MPL-2.0                                       | `cssparser`, `cssparser-macros`, `dtoa-short`, `selectors`, `option-ext` | Yes. MPL-2.0 is file-level copyleft: it applies only to those crates' own files, which Fizz uses unmodified. |
| Zlib, BSD-2/3-Clause, ISC, BSL-1.0, 0BSD, CC0 | various                                                                  | Yes, permissive.                                                                                             |
| CDLA-Permissive-2.0                           | `webpki-roots` (Bloop)                                                   | Yes, permissive data license.                                                                                |
| `MIT OR Apache-2.0 OR LGPL-2.1-or-later`      | `r-efi`                                                                  | Yes, used under MIT or Apache-2.0.                                                                           |

## Copied code

No source files with a foreign copyright header or "copied from" / "adapted
from" notes were found in either app.

## Keeping this up to date

Check again when adding a dependency, font or icon. Anything that is not open
source, or whose license is not compatible with MIT, must not be added.
