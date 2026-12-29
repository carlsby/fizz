[← Fizz](../../README.md)

<img src="public/bloop.svg" alt="Bloop" width="64" />

# Bloop

Bloop is a Windows app for looking up DNS records and WHOIS data, seeing which devices are on your network, and a few everyday developer chores, in tabs that keep their state. Everything runs on your own computer: there are no accounts and no telemetry.

![Bloop's DNS Lookup in dark mode](docs/screenshot.png)

## Features

| Area          | Tools                                                                                                                                                                                                                                                                                                                         |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **DNS**       | **DNS Lookup** queries all record types by default (A, AAAA, CNAME, MX, TXT, NS, SOA, CAA, SRV; PTR for IP addresses) through Bloop's own resolver, `nslookup` or `Resolve-DnsName`. **WHOIS** starts at whois.iana.org, follows the referrals and summarises registrar, dates, name servers and status. Both keep a history. |
| **Network**   | **Public IP** shows your IPv4 and IPv6 addresses. **Network Devices** lists everything on your local network (see below).                                                                                                                                                                                                     |
| **Utilities** | Command Runner (live output, history, side-by-side comparison of two shells), Password Generator, Snippets, Markdown Preview, Timestamp Converter                                                                                                                                                                             |
| **Shell**     | Tabs that keep their state, middle-click to close, command palette (`Ctrl+K`), integrated terminal, settings                                                                                                                                                                                                                  |

### Network Devices

A scan combines several sources, so devices that block ping still appear and most of them get a name:

1. Every address in your subnet gets an ICMP ping (`IcmpSendEcho`). Subnets larger than /22 scan only the /24 around your computer.
2. The Windows neighbour (ARP) table adds devices that did not answer.
3. Names come from mDNS / DNS-SD (phones, printers, TVs, Chromecasts), from SSDP / UPnP device descriptions (routers, TVs, consoles) and from Windows name resolution.
4. Makers come from the IEEE register of network card makers. Bloop downloads Wireshark's copy of it (`manuf`) into its data folder and refreshes it every 60 days. Phones that use a private (random) MAC address have no maker, and are marked "private".

You can rename a device. The name is stored with its MAC address. Devices not seen in earlier scans of the same network are marked "New".

### Terminal

The terminal panel works like VS Code's. The `+` button opens your default shell, and the arrow next to it lists every shell found: Windows PowerShell, PowerShell 7, Command Prompt, Git Bash and each WSL distribution (with its own login shell, for example zsh).

- Tabs close with a middle click, can be dragged to reorder, and have a context menu.
- **F11** shows the terminal in full screen, and the button in the panel header does the same.
- **Ctrl+Ö** opens a new terminal.
- Bloop uses the font from your Windows Terminal settings, so oh-my-posh and starship prompt symbols (Nerd Fonts) look the same as there.

### Language

The interface is in English and Swedish. You choose English or Swedish under Settings → Language, or search "language" / "språk" in the command palette. **System** follows the Windows display language. Error messages that come from Windows or from network services are shown as they are.

## Keyboard shortcuts

You can change every shortcut under Settings → Keyboard shortcuts.

| Shortcut                      | Action                        |
| ----------------------------- | ----------------------------- |
| `Ctrl+K`                      | Command palette               |
| `Ctrl+B`                      | Show or hide the sidebar      |
| `` Ctrl+` ``                  | Show or hide the terminal     |
| `Ctrl+Ö`                      | New terminal                  |
| `F11`                         | Terminal in full screen       |
| `Ctrl+W` / `Ctrl+Shift+T`     | Close tab / reopen closed tab |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Next tab / previous tab       |
| `Ctrl+,`                      | Settings                      |
| `Ctrl+Shift+H`                | Home                          |

## Your data

Bloop keeps its data in `%APPDATA%\se.carlsby.bloop\`: `bloop.db` (settings, open tabs, history, snippets and saved commands) and `manuf.txt` (the list of network card makers). Settings → History & data can open, export, import or reset it.

## Security and privacy

- **No shell string building from tool input.** Programs are started with argument vectors. Host names and IP addresses are validated in Rust before use. The only place a command string reaches a shell is the Command Runner, where you typed it on purpose. PowerShell scripts are passed with `-EncodedCommand`, and values inside them are validated and single-quote escaped.
- **Passwords** are generated with the Web Crypto API (rejection sampling, no modulo bias). They are never saved or sent anywhere.
- **Local-first.** No accounts or telemetry. Network requests happen only when you run a tool that needs them, plus the update check at start and every six hours, which you can turn off in Settings. Two more, both triggered by a scan: Network Devices sends mDNS and SSDP queries on your local network, and it downloads the maker list from wireshark.org at most every 60 days. The Public IP tool lists the services it contacted. Monaco, fonts and every other asset are bundled, so nothing is loaded from a CDN.
- **Links** from the terminal and the Markdown preview are only opened if they are `http`, `https` or `mailto`, and Rust checks them before they open.

## Limitations

- **nslookup** prints localized labels on Windows and no TTLs. Bloop parses its answers on a best-effort basis and always shows the raw output too. Resolve-DnsName is parsed exactly but does not support CAA.
- **Network Devices** can't see devices on other subnets or VLANs (guest networks, for example). Phones in sleep mode may not answer until they wake up.
- **WSL shells** need at least one installed distribution.

## Development

See [Development](../../docs/development.md) for requirements, commands and tests. Bloop also has live checks against the real network and operating system (LAN scan, ConPTY, WHOIS), skipped by default:

```powershell
cargo test -p bloop --lib -- --ignored --nocapture
```

### Architecture

```
src/                      React frontend
  app/                    Shell: title bar, sidebar, tabs, palette, terminal panel, status bar, theme, shortcuts, bootstrap
  components/             Shared UI (ui/, Editor, HistoryPanel, OutputLog, ToolHeader, ContextMenu)
  features/<area>/        One folder per tool area (dns, network, env, utils, settings, home)
  i18n/                   t("English text") and the Swedish dictionary (sv.ts)
  hooks/                  useTabState and useHistory (from @fizz/hooks), useProcess (streamed processes)
  lib/ipc.ts              Typed wrappers for every Rust command; keep in sync with src-tauri
  stores/                 settings, workspace (tabs/sidebar), shell detection, toasts, running processes
                          (persisted in SQLite through @fizz/hooks)
  tools/registry.tsx      Tool definitions (lazy-loaded); add new tools here

src-tauri/src/            Rust backend
  env.rs                  Shell detection: PowerShell 7, Git Bash, WSL distributions
  process.rs              Process runner: argument vectors, live output via IPC channels, cancellation (tree kill)
  pty.rs                  Interactive terminals on ConPTY (portable-pty), one per shell profile
  net/                    dns (hickory), dns_cli (nslookup, Resolve-DnsName), whois, public_ip,
                          lan (ping sweep + ARP table), discovery (mDNS, SSDP/UPnP, maker list)
  tools/                  files, system (app info, opening links, Windows Terminal font)
  db.rs                   SQLite: kv and history (from fizz-core), snippets, saved commands, export/import
```

### Adding a tool

1. Create `src/features/<area>/MyTool.tsx` exporting a default component that takes `{ tabId }`.
2. Use `useTabState(tabId, key, initial)` for anything that should survive tab switches and restarts.
3. Register it in `src/tools/registry.tsx`.
4. Wrap visible text in `t("…")` and add the Swedish text to `src/i18n/sv.ts`. The test suite fails if one is missing.
5. If it needs native code, add a `#[tauri::command]` in `src-tauri/src`, register it in `lib.rs`, and add a typed wrapper in `src/lib/ipc.ts`.

## Stack

|                                                                                                                  |                  | Used for                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------- |
| <img src="https://cdn.simpleicons.org/tauri" width="20" alt="" />                                                | **Tauri 2**      | Turns the web interface into a Windows app: window, the bridge to Rust, file dialogs and the installer     |
| <img src="https://cdn.simpleicons.org/rust/CE422B" width="20" alt="" />                                          | **Rust**         | Everything that talks to the computer and network: DNS, WHOIS, network scan, terminals, commands, database |
| <img src="https://cdn.simpleicons.org/react" width="20" alt="" />                                                | **React**        | The interface: tools, tabs, sidebar and settings                                                           |
| <img src="https://cdn.simpleicons.org/typescript" width="20" alt="" />                                           | **TypeScript**   | The language the interface is written in                                                                   |
| <img src="https://cdn.simpleicons.org/vite" width="20" alt="" />                                                 | **Vite**         | Builds the interface, with hot reload during development                                                   |
| <img src="https://cdn.simpleicons.org/tailwindcss" width="20" alt="" />                                          | **Tailwind CSS** | Styling, light and dark theme                                                                              |
| <img src="https://raw.githubusercontent.com/pmndrs/zustand/main/docs/bear.jpg" width="20" alt="" />              | **Zustand**      | App state while it runs: settings, open tabs, terminal sessions                                            |
| <img src="https://cdn.simpleicons.org/sqlite" width="20" alt="" />                                               | **SQLite**       | Keeps settings, tabs, history, snippets and saved commands between restarts                                |
| <img src="https://raw.githubusercontent.com/microsoft/vscode/main/resources/linux/code.png" width="20" alt="" /> | **Monaco**       | The VS Code editor, used in Snippets and Markdown Preview                                                  |
| <img src="https://raw.githubusercontent.com/xtermjs/xtermjs.org/master/images/favicon.png" width="20" alt="" />  | **xterm.js**     | Draws the terminal panel; Rust runs the shell behind it                                                    |
