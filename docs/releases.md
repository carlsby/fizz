# Releases

[← Fizz](../README.md)

Each app is released on its own, with a tag per app:

```
noot-v2.2.0
bloop-v0.2.0
ploof-v0.2.0
```

A tag starts a GitHub Actions workflow that:

1. builds the app's NSIS installer, with update files (`installer/updater.conf.json`),
2. signs the update with Fizz's update key (Tauri updater),
3. creates a GitHub release with the installer, `SHA256SUMS.txt`, `latest.json` for the updater and a build attestation,
4. rebuilds `Fizz-setup.exe` (`installer/fizz-setup.nsi`) with the latest installer of every app.

`Fizz-setup.exe` lives in a rolling release with the tag `fizz`, which is always marked as the latest release. It also holds each app's update file, `noot.json`, `bloop.json` and `ploof.json`, which the apps' updaters read. The workflow can also be run by hand to rebuild it.

The tag's version must match the version in the app's `tauri.conf.json`, `Cargo.toml` and `package.json`.

Versions follow [semantic versioning](https://semver.org).

## The update key

The private update key is a GitHub Actions secret and is never in the repository. Only the public key is in each app's `tauri.conf.json`. Creating or changing a key needs the maintainer's go-ahead, since installed apps can only update with the key they already trust.

## Builds

Builds should be repeatable: versions are locked in `package-lock.json` and `Cargo.lock`, Rust's version is set in `rust-toolchain.toml`, and nothing but dependencies is downloaded during a build.
