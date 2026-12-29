# Moving existing users to Fizz

How people who already run Noot or Bloop from the old repositories move over to
the apps built here.

Last checked: 2026-12-29.

## Old and new versions

| App   | Last release in the old repository             | First release from Fizz | Identifier         |
| ----- | ---------------------------------------------- | ----------------------- | ------------------ |
| Noot  | 2.1.1, as "Noot next" (`se.carlsby.noot.next`) | 2.2.0                   | `se.carlsby.noot`  |
| Bloop | 0.1.0                                          | 0.2.0                   | `se.carlsby.bloop` |
| Ploof | none, new in Fizz                              | 0.1.0                   | `se.carlsby.ploof` |

The releases from the old repositories have no updater, so they never move over on
their own. People install a Fizz release once, by hand or with `Fizz-setup.exe`.
From then on each app checks for updates itself (see [Releases](releases.md)).

## Bloop

Bloop keeps its identifier, so installing 0.2.0 over 0.1.0 replaces the app in
place and keeps the data in `%APPDATA%\se.carlsby.bloop\`.

## Noot ("Noot next")

Noot changed identifier from `se.carlsby.noot.next` to `se.carlsby.noot`, so the
new version is installed next to the old one, and then takes over from it:

- The installer removes the old "Noot next" quietly after installing
  (`apps/noot/src-tauri/windows/hooks.nsh`). Its uninstaller keeps the data.
- On first start Noot copies `%APPDATA%\se.carlsby.noot.next\` and the WebView2
  localStorage from `%LOCALAPPDATA%\se.carlsby.noot.next\`, checks the copied
  database, and renames the old data folder to `se.carlsby.noot.next.old`
  (`apps/noot/src-tauri/src/migrate.rs`).

## Noot 1.x

Noot 1.x (Electron, notes in `%APPDATA%\Noot\Noot_save`, installed in
`%LOCALAPPDATA%\Programs\noot`) is a separate app. The new Noot does not remove it
or its notes, and both can be installed at once. Its notes come over with
**Settings → Import from the old Noot**, which can be run again without making
duplicates (`apps/noot/src/legacy.ts`).

The Start menu entries are apart (`Noot` for 1.x, `Fizz\Noot` for the new one).
The desktop shortcut is not: both are called `Noot.lnk`, so installing the new Noot
replaces 1.x's desktop shortcut. Noot 1.x still starts from the Start menu.

## The old repositories

No last release pointing at Fizz is needed, since there is no updater to redirect.
Still to do:

- A note at the top of the READMEs in `carlsby/noot` and `carlsby/bloop`: "Moved to
  carlsby/fizz".
- Archiving both repositories (not deleting them).
