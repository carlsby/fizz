<img src="public/fizz.svg" alt="Fizz" width="64" />

# Fizz

Fizz is a small suite of open source Windows apps. Download the Fizz hub, pick the apps you want, and Fizz installs and updates them for you. Every app also works on its own, everything runs on your own computer, and there are no accounts and no telemetry.

> **Status:** Noot and Bloop live here and work today. Ploof and the hub are being built.

## <img src="apps/noot/public/noot.svg" width="28" alt="" /> Noot

A quiet, local-first notes app. Write in a rich text editor, keep notes in folders, and find them again with search, favourites and sorting.

- Rich text with headings, checklists, links and images, stored as Markdown
- Folders and subfolders you rearrange by dragging, and a trash with restore
- Autosave, light and dark mode, and a focus mode
- Backups as JSON, and import from the old Noot 1.x

![Noot in dark mode](apps/noot/docs/screenshot.png)

**[Read more about Noot →](apps/noot/README.md)**

## <img src="apps/bloop/public/bloop.svg" width="28" alt="" /> Bloop

DNS and WHOIS lookups, the devices on your network, a terminal and a handful of everyday developer tools, in tabs that keep their state.

- DNS Lookup through Bloop's own resolver, `nslookup` or `Resolve-DnsName`, and WHOIS that follows referrals
- Network Devices names what is on your network with ping, ARP, mDNS and UPnP
- An integrated terminal for PowerShell, Command Prompt, Git Bash and WSL
- A command palette (`Ctrl+K`), history and snippets

**[Read more about Bloop →](apps/bloop/README.md)**

## <img src="apps/ploof/public/ploof.svg" width="28" alt="" /> Ploof

Frees up disk space: temp files, caches, developer leftovers, unused programs and games. Nothing is deleted straight away: files go to a quarantine you can empty whenever you like.

Ploof is being built.

## The hub

The hub installs, updates and removes the apps, keeps shared settings such as language and theme in one place, and searches every app with `Ctrl+K`. Uninstalling it leaves your apps and their data alone. The hub is being built.

## Installing

1. Download `Fizz-setup.exe` from the [latest release](https://github.com/carlsby/fizz/releases/latest).
2. Run it. Windows shows **"Windows protected your PC"** because Fizz is not code-signed: click **More info**, then **Run anyway**.
3. Pick your apps in the hub.

[Installing Fizz](docs/installing.md) explains Smart App Control and how to check a download.

## Documentation

- [Installing](docs/installing.md): SmartScreen, Smart App Control and checking downloads
- [Development](docs/development.md): requirements, commands, tests and how the repository is laid out
- [Adding an app](docs/adding-an-app.md): layout, icon and accent colour
- [Releases](docs/releases.md): tags, the release workflow and the manifest
- [Commits](docs/commits.md): how to write commits and pull requests
- [Contributing](CONTRIBUTING.md) and [Security](SECURITY.md)

## Stack

Tauri 2 and Rust for everything that touches the computer, React and TypeScript for the interfaces, SQLite for each app's data, and GitHub Actions for builds and releases. The interfaces are in English and Swedish.

## License

[MIT](LICENSE). Every app, crate and package in this repository is under the same license.
