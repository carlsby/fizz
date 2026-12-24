# Installing Fizz

[← Fizz](../README.md)

## The hub

Download `Fizz-setup.exe` from the [latest release](https://github.com/carlsby/fizz/releases/latest) and run it. The hub then installs the apps you pick. Each app's installer can also be downloaded and run on its own.

Ploof and the hub are being built. Until then, Noot and Bloop are released as separate installers.

## "Windows protected your PC"

Fizz is not code-signed, so Windows SmartScreen shows **"Windows protected your PC"** the first time you run an installer. Click **More info**, then **Run anyway**. This happens once: the hub downloads the apps itself, so they open without the warning.

## Smart App Control

On computers with **Smart App Control** turned on, Windows may block unsigned apps completely, and there is no **Run anyway**. You can build Fizz from source instead: see [Development](development.md).

## Checking a download

Every release has a SHA-256 checksum and a GitHub build attestation, so you can check that a file is unchanged and was built from this repository:

```powershell
Get-FileHash .\Fizz-setup.exe -Algorithm SHA256          # compare with SHA256SUMS.txt in the release
gh attestation verify .\Fizz-setup.exe --repo carlsby/fizz
```

The hub does both checks automatically before it installs or updates an app, and updates are also signed with Fizz's own update key.

## Where your data is

Each app keeps its data in its own folder, `%APPDATA%\se.carlsby.<app>\`. Installing, updating or removing the hub never touches it. Each app's README says what it stores there.
