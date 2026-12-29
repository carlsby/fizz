[← Fizz](../../README.md)

<img src="public/noot.svg" alt="Noot" width="64" />

# Noot

**Noot** is a quiet, local-first notes app for Windows. Write in a rich text editor, keep your notes in folders, and find them again with search, favourites and sorting. Everything stays on your computer: there are no accounts, no sync and no telemetry.

![Noot in dark mode](docs/screenshot.png)

## Features

- **Rich text editor** with headings, lists, checklists, links and images. Notes are stored as Markdown.
- **Folders and subfolders** that you can rearrange by dragging.
- **Opens where you left off**, in the same note and folder.
- **Favourites, search and sorting**, plus a trash with restore.
- **Autosave** with a visible save status.
- **Custom menus** on right-click, and tooltips that show each shortcut.
- **Light and dark mode**, adjustable text size and a focus mode.
- **English and Swedish.** Noot follows the language Windows uses, or the one you choose in Settings.
- **Backups**: export and import everything as JSON, or a single note as Markdown.

## Keyboard shortcuts

| Shortcut                       | Action                                  |
| ------------------------------ | --------------------------------------- |
| `Ctrl+N` / `Ctrl+K` / `Ctrl+S` | New note / search / save now            |
| `Ctrl+B` / `Ctrl+I` / `Ctrl+U` | Bold / italic / underline               |
| `Ctrl+Shift+X`                 | Strikethrough                           |
| `Ctrl+Space`                   | Clear formatting                        |
| `Ctrl+1` / `Ctrl+2` / `Ctrl+3` | Heading 1–3                             |
| `Ctrl+0`                       | Body text                               |
| `Ctrl+Shift+7` / `8` / `9`     | Numbered list / bullet list / checklist |
| `Ctrl+Enter`                   | Check off a checklist item              |
| `Tab` / `Shift+Tab`            | Indent / outdent a list item            |
| `Ctrl+L`                       | Add or edit a link                      |
| `Ctrl+Shift+V`                 | Paste without formatting                |
| `Ctrl+Z` / `Ctrl+Y`            | Undo / redo                             |

You can also type `- `, `1. `, `[] ` or `# ` at the start of a line.

## Your data

Notes are saved in `%APPDATA%\se.carlsby.noot\noot.sqlite3`. Use **Settings → Export backup** for a portable backup.

Noot used to be called Noot Next. Installing Noot removes Noot Next, and on its first start Noot moves the notes, folders and settings over automatically. The old folder is kept as `%APPDATA%\se.carlsby.noot.next.old\` and is never deleted.

### Moving from Noot 1.x

Open **Settings → Import from the old Noot**. Noot reads `%APPDATA%\Noot\Noot_save` directly, or lets you choose the `.db` files yourself, for example ones copied from another computer.

- Each old list becomes a note with a checklist, and drawings become images.
- Folders and subfolders keep their structure.
- You can import more than once. Only missing notes are added, and edited notes are never overwritten. Noot 1.x itself is not changed.

## Security and privacy

- No accounts, no sync and no telemetry. The only network request is the update check, which you can turn off in Settings.
- Stored notes are rendered without interpreting raw HTML. The only exception is a bare `<u>` for underline.
- Pasted HTML is rebuilt from an allowlist of tags and attributes.
- Only `http`, `https` and `mailto` links can be opened, and Rust checks them again before they open.
- Images are embedded in the note. External images are never loaded.

## Limitations

- Notes stay on one computer. Use a backup to move them to another.
- Images can be at most 1.5 MB each.
- The browser preview (`npm run dev:web -w apps/noot`) keeps its notes in the browser's localStorage, separate from the desktop app.

## Development

See [Development](../../docs/development.md) for requirements, commands and tests. What is special about Noot:

```text
src/App.tsx            Interface and workflows
src/RichEditor.tsx     Rich text editor
src/richtext.ts        HTML ↔ Markdown and cleaning of pasted HTML
src/Menu.tsx           Dropdowns and context menus
src/Tooltip.tsx        Shared tooltip
src/IconButton.tsx     Buttons that only show an icon
src/Modal.tsx          The frame around every dialog
src/Toast.tsx          Short messages at the bottom of the window
src/dialogs/           Folder, link, settings, shortcut and confirm dialogs
src/i18n/              t("English text") and the Swedish dictionary
src/lib/ipc.ts         Tauri calls and the browser preview's storage
src/data.ts            Backup validation and plain text previews
src/folders.ts         Folder hierarchy
src/place.ts           Last open note and folder
src/legacy.ts          Import from Noot 1.x
src/types.ts           Types for notes, folders and settings
src-tauri/src/lib.rs   SQLite, Tauri commands and file dialogs
src-tauri/src/migrate.rs  Moving the data over from Noot Next
tests/                 Tests, run with Vitest
```

## Stack

|                                                                         |                                | Used for                                                                                                              |
| ----------------------------------------------------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| <img src="https://cdn.simpleicons.org/tauri" width="20" alt="" />       | **Tauri 2**                    | Turns the web interface into a Windows app: window, the bridge to Rust, file dialogs, opening links and the installer |
| <img src="https://cdn.simpleicons.org/rust/CE422B" width="20" alt="" /> | **Rust**                       | Everything that touches the computer: the database, backups and exports, and checking links before they open          |
| <img src="https://cdn.simpleicons.org/react" width="20" alt="" />       | **React**                      | The interface: note list, folders, editor, menus and settings                                                         |
| <img src="https://cdn.simpleicons.org/typescript" width="20" alt="" />  | **TypeScript**                 | The language the interface is written in, with strict type checking                                                   |
| <img src="https://cdn.simpleicons.org/vite" width="20" alt="" />        | **Vite**                       | Builds the interface, with hot reload during development and the browser preview                                      |
| <img src="https://cdn.simpleicons.org/sqlite" width="20" alt="" />      | **SQLite**                     | Stores notes, folders and settings on your computer (through rusqlite)                                                |
| <img src="https://cdn.simpleicons.org/markdown" width="20" alt="" />    | **react-markdown, remark-gfm** | Show the Markdown a note is stored as, including checklists and tables, in the editor                                 |
| <img src="https://cdn.simpleicons.org/markdown" width="20" alt="" />    | **Turndown**                   | Turns what you write and paste into Markdown                                                                          |
| <img src="https://cdn.simpleicons.org/lucide" width="20" alt="" />      | **Lucide**                     | The icons                                                                                                             |
