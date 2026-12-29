# Adding an app

[← Fizz](../README.md)

1. Create `apps/<name>/` with the same layout as the others: `src/`, `src-tauri/`, `public/<name>.svg` and a `README.md`.
2. Give it the identifier `se.carlsby.<name>`. Never change an identifier once the app is released: its data folder and its updates depend on it.
3. Use the shared code for what it already covers: `@fizz/theme` for colours, `@fizz/i18n` for texts, `@fizz/hooks` and `fizz-core` for storage, and `fizz-shell` for opening links. See [Development](development.md#shared-code).
4. Wrap every visible text in `t("…")` and add the Swedish text. The test suite fails if one is missing.
5. Turn on updates: add `tauri-plugin-updater` and `tauri-plugin-process`, copy `plugins.updater` from another app's `tauri.conf.json` with the endpoint pointing at `<name>.json`, and show `UpdateButton` from `@fizz/ui`.
6. Add the app to the release workflow (its tag) and to `installer/fizz-setup.nsi`. See [Releases](releases.md).

## Icon and accent colour

Draw the icon in the same style as the others: a 128 × 128 rounded square (`rx="33"`) in the app's colour, a white geometric lowercase letter, and a small light dot in the top right corner.

Add the app's colour to `APP_COLORS` in `packages/theme/src/index.ts`. A test checks that it matches the colour in the icon.

| App   | Colour    |
| ----- | --------- |
| Noot  | `#4668e8` |
| Bloop | `#0f9e90` |
| Ploof | `#e8643c` |
| Fizz  | `#1e2130` |
