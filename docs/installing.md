# Installing Fizz

[← Fizz](../README.md)

## Fizz-setup.exe

Download `Fizz-setup.exe` from the [latest release](https://github.com/carlsby/fizz/releases/latest), run it and tick the apps you want. Each app's installer can also be downloaded and run on its own, and each app is uninstalled on its own under **Installed apps** in Windows.

## Updates

Each app checks for a newer version when it starts and every six hours while it runs, and shows an **Update** button when one is out. Nothing is downloaded until you click it; the app then installs the update and restarts. You can turn the check off in each app's settings. The check reads a small file from the `fizz` release on GitHub (`noot.json`, `bloop.json` or `ploof.json`) and sends nothing about you or your computer.

## "Windows protected your PC"

Fizz is not code-signed, so Windows SmartScreen shows **"Windows protected your PC"** the first time you run an installer. Click **More info**, then **Run anyway**. This happens once: updates are installed by the app itself, so they run without the warning.

## Smart App Control

On computers with **Smart App Control** turned on, Windows may block unsigned apps completely, and there is no **Run anyway**. You can build Fizz from source instead: see [Development](development.md).

## Checking a download

Every release has a SHA-256 checksum and a GitHub build attestation, so you can check that a file is unchanged and was built from this repository:

```powershell
Get-FileHash .\Fizz-setup.exe -Algorithm SHA256          # compare with SHA256SUMS.txt in the release
gh attestation verify .\Fizz-setup.exe --repo carlsby/fizz
```

Updates are also signed with Fizz's own update key, and an app only installs an update with a valid signature.

## Where your data is

Each app keeps its data in its own folder, `%APPDATA%\se.carlsby.<app>\`. Installing, updating or uninstalling an app never touches it. Each app's README says what it stores there.
