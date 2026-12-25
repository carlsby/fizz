/**
 * Swedish translations. The English text is the key, so a missing entry falls back to English.
 * i18n.test.ts fails when a t("…") call in the source has no entry here.
 */
export const sv: Record<string, string> = {
  "…": "…",
  // Shell
  Overview: "Översikt",
  Clean: "Rensa",
  Quarantine: "Karantän",
  Settings: "Inställningar",
  "Toggle sidebar": "Visa/dölj sidopanelen",
  "Toggle theme": "Byt tema",
  Minimize: "Minimera",
  Maximize: "Maximera",
  Restore: "Återställ",
  Close: "Stäng",
  "In quarantine: {size}": "I karantän: {size}",
  "Empty now": "Töm nu",

  // Shared components
  Copy: "Kopiera",
  Dismiss: "Stäng",
  "Could not copy to clipboard.": "Kunde inte kopiera till urklipp.",

  // Overview
  "Disk usage per drive, and a quick clean of everything marked safe.":
    "Diskanvändning per enhet, och en snabbrensning av allt som är märkt säkert.",
  "{size} free": "{size} ledigt",
  "of {size}": "av {size}",
  "Quick Clean": "Snabbrensning",
  "Only categories marked safe are included.": "Bara kategorier som är märkta säkra tas med.",
  "Clean {size}": "Rensa {size}",
  "Freed {freed}, moved {moved} to quarantine.":
    "Frigjorde {freed}, flyttade {moved} till karantän.",

  // Clean
  "Scan a category to see what it would move before anything happens. Nothing is touched until you clean.":
    "Skanna en kategori för att se vad den skulle flytta innan något händer. Inget rörs förrän du rensar.",
  "Scan all": "Skanna alla",
  Scan: "Skanna",
  "Scan again": "Skanna igen",
  "Skips quarantine": "Hoppar över karantän",
  "If it is removed:": "Om det tas bort:",
  "Cleaning…": "Rensar…",
  "Moved {size} to quarantine.": "Flyttade {size} till karantän.",
  "Freed {size}.": "Frigjorde {size}.",
  "Emptying…": "Tömmer…",
  "Emptying… {done} of {total} ({percent})": "Tömmer… {done} av {total} ({percent})",
  "1 item stays in quarantine because it could not be removed, for example because it is in use.":
    "1 sak ligger kvar i karantänen eftersom den inte gick att ta bort, till exempel för att den används.",
  "{n} items stay in quarantine because they could not be removed, for example because they are in use.":
    "{n} saker ligger kvar i karantänen eftersom de inte gick att ta bort, till exempel för att de används.",
  "{n} skipped": "{n} hoppades över",
  "Nothing found.": "Inget hittades.",
  "1 item found": "1 sak hittades",
  "{n} items found": "{n} saker hittades",
  "…and {n} smaller items": "…och {n} mindre saker",
  "Clean {name}?": "Rensa {name}?",
  Cancel: "Avbryt",
  "Move to quarantine": "Flytta till karantän",
  Remove: "Ta bort",
  "1 item, {size}.": "1 sak, {size}.",
  "{n} items, {size}.": "{n} saker, {size}.",
  "They are moved to the quarantine, where you can restore them. The space is freed when the quarantine is emptied.":
    "De flyttas till karantänen, där du kan återställa dem. Utrymmet frigörs när karantänen töms.",
  "This category skips quarantine, so they are removed straight away. They rebuild themselves when needed.":
    "Den här kategorin hoppar över karantänen, så de tas bort direkt. De byggs upp igen när de behövs.",

  // Safety levels
  Safe: "Säker",
  "Check first": "Kolla först",
  "You decide": "Du avgör",

  // Cleaners
  "Temporary files": "Tillfälliga filer",
  "Files programs and installers leave in your temp folder.":
    "Filer som program och installationer lämnar i din temp-mapp.",
  "Nothing you will notice. Files a program still has open are skipped.":
    "Inget du märker. Filer som ett program fortfarande har öppna hoppas över.",
  "Browser caches": "Webbläsarcache",
  "Cached pages, scripts and images from Chrome, Edge, Brave and Firefox. Cookies, history and passwords are not touched.":
    "Sparade sidor, skript och bilder från Chrome, Edge, Brave och Firefox. Kakor, historik och lösenord rörs inte.",
  "Websites load a little slower the first time, until the cache fills again.":
    "Webbplatser laddar lite långsammare första gången, tills cachen har fyllts igen.",
  "Thumbnail cache": "Miniatyrcache",
  "The small previews File Explorer keeps of your pictures and videos.":
    "De små förhandsbilderna som Utforskaren sparar av dina bilder och videor.",
  "Explorer draws the previews again as you browse. The files it has open are skipped.":
    "Utforskaren ritar förhandsbilderna igen när du bläddrar. Filerna den har öppna hoppas över.",
  "Crash dumps": "Kraschdumpar",
  "Memory dumps Windows saves when a program crashes.":
    "Minnesdumpar som Windows sparar när ett program kraschar.",
  "Nothing, unless you are about to send a crash to a program's developer.":
    "Inget, om du inte tänker skicka en krasch till programmets utvecklare.",

  // Why a path was skipped
  "In use by another program": "Används av ett annat program",
  "Access denied": "Åtkomst nekad",
  "Already gone": "Redan borta",
  "Outside the scanned folder": "Utanför den skannade mappen",
  "In a protected folder": "I en skyddad mapp",
  "A folder that must stay": "En mapp som måste finnas kvar",
  "Already in quarantine": "Redan i karantän",
  "Could not be moved": "Kunde inte flyttas",

  // Quarantine
  "Cleaned files wait here until the quarantine is emptied. They take up space until then.":
    "Rensade filer väntar här tills karantänen töms. Fram till dess tar de plats.",
  "Empty all ({size})": "Töm allt ({size})",
  "Nothing has been cleaned yet.": "Inget har rensats än.",
  "Every clean is listed here, also after the quarantine is emptied.":
    "Varje rensning listas här, även efter att karantänen har tömts.",
  Empty: "Töm",
  "Empty the quarantine?": "Tömma karantänen?",
  "{size} is removed for good and cannot be restored.":
    "{size} tas bort för gott och kan inte återställas.",
  "Restored.": "Återställd.",
  Moving: "Flyttas",
  "In quarantine": "I karantän",
  Restored: "Återställd",
  Emptied: "Tömd",
  Removed: "Borttagen",
  Skipped: "Hoppades över",

  // Errors from Rust
  "Scan this category again before cleaning it.": "Skanna kategorin igen innan du rensar den.",
  "This item is no longer in quarantine.": "Det här finns inte längre i karantänen.",
  "Something already exists where the item was.": "Något finns redan där det låg.",
  "Invalid link": "Ogiltig länk",
  "This kind of link is not supported.": "Den här sortens länk stöds inte.",

  // Windows and the recycle bin
  "Needs administrator": "Kräver administratör",
  "Restart as administrator": "Starta om som administratör",
  "Windows asks first. Ploof then starts again with administrator rights.":
    "Windows frågar först. Sedan startar Ploof igen med administratörsrättigheter.",
  "Ploof was not started as administrator.": "Ploof startades inte som administratör.",
  "Shader caches": "Shadercacher",
  "Compiled shaders that NVIDIA, AMD and Intel drivers, DirectX and Steam keep so games load faster.":
    "Kompilerade shaders som drivrutiner från NVIDIA, AMD och Intel, DirectX och Steam sparar så att spel laddar snabbare.",
  "Games may stutter or load slowly the first time, while the shaders are built again.":
    "Spel kan hacka eller ladda långsamt första gången, medan shaders byggs igen.",
  "Recycle bin": "Papperskorgen",
  Deleted: "Borttagen",
  "What you have deleted on each drive, the longest deleted first.":
    "Det du har tagit bort på varje enhet, med det som togs bort för längst sedan först.",
  "It is gone for good and cannot be restored from the recycle bin.":
    "Det försvinner för gott och kan inte återställas från papperskorgen.",
  "Windows Update downloads": "Nedladdningar från Windows Update",
  "Updates Windows has downloaded. Installed ones are not needed again.":
    "Uppdateringar som Windows har laddat ner. De som redan är installerade behövs inte igen.",
  "Nothing you notice. An update that is not yet installed is downloaded again.":
    "Inget du märker. En uppdatering som inte är installerad än laddas ner igen.",
  "Previous Windows": "Tidigare Windows",
  "Windows.old: the previous Windows, kept after an upgrade so you can go back. Windows removes it by itself after about ten days.":
    "Windows.old: det tidigare Windows, som sparas efter en uppgradering så att du kan gå tillbaka. Windows tar bort den själv efter ungefär tio dagar.",
  "You can no longer go back to the previous version of Windows.":
    "Du kan inte längre gå tillbaka till den tidigare versionen av Windows.",

  // Developer
  Developer: "Utvecklare",
  "Build folders and package caches from your projects and tools. They come back when you install or build again.":
    "Byggmappar och paketcacher från dina projekt och verktyg. De kommer tillbaka när du installerar eller bygger igen.",
  "Projects are looked for in your user folder.": "Projekt letas efter i din användarmapp.",
  "Projects are looked for in {folders}.": "Projekt letas efter i {folders}.",
  Change: "Ändra",
  "Found {n}…": "Hittat {n} …",
  "{done} of {total} ({percent})": "{done} av {total} ({percent})",
  "Project last changed": "När projektet senast ändrades",
  "Build folders": "Byggmappar",
  "node_modules, Rust target, Unity Library and other build folders in your projects, oldest project first. Projects changed in the last 30 days start unticked.":
    "node_modules, Rusts target, Unitys Library och andra byggmappar i dina projekt, äldsta projektet först. Projekt som har ändrats de senaste 30 dagarna är urbockade från början.",
  "The project needs installing or building again before it runs, which takes time and may download a lot.":
    "Projektet behöver installeras eller byggas igen innan det går att köra, vilket tar tid och kan ladda ner mycket.",
  "Package caches": "Paketcacher",
  "Packages npm, Cargo, Gradle, NuGet and pip keep so they need not download them again.":
    "Paket som npm, Cargo, Gradle, NuGet och pip sparar så att de inte behöver ladda ner dem igen.",
  "The next install or build downloads the packages it needs again.":
    "Nästa installation eller bygge laddar ner de paket som behövs igen.",
  "Project folders": "Projektmappar",
  "Show Developer": "Visa Utvecklare",
  "Build folders and package caches from programming projects.":
    "Byggmappar och paketcacher från programmeringsprojekt.",
  "The Developer view looks for build folders in these folders and the folders inside them.":
    "Utvecklarvyn letar efter byggmappar i de här mapparna och mapparna i dem.",
  Default: "Standard",
  "Add folder": "Lägg till mapp",

  // Games
  Games: "Spel",
  "Installed games with when you last played them, and mod packs and recordings you may no longer need.":
    "Installerade spel och när du senast spelade dem, och modpaket och inspelningar som du kanske inte behöver längre.",
  "Installed games": "Installerade spel",
  "Read from Steam, Epic, Battle.net and CurseForge, the game played longest ago first. Games are uninstalled in their own launcher.":
    "Hämtade från Steam, Epic, Battle.net och CurseForge, med det spel som spelades för längst sedan först. Spel avinstalleras i sin egen launcher.",
  Refresh: "Uppdatera",
  "No games found.": "Inga spel hittades.",
  Unknown: "Okänt",
  "Never played": "Aldrig spelat",
  "Open folder": "Öppna mapp",
  Uninstall: "Avinstallera",
  "Steam asks before it uninstalls the game.": "Steam frågar innan spelet avinstalleras.",
  "Opens your Epic library, where you can uninstall the game.":
    "Öppnar ditt Epic-bibliotek, där du kan avinstallera spelet.",
  "Opens Installed apps in Windows, where you can uninstall the game.":
    "Öppnar Installerade appar i Windows, där du kan avinstallera spelet.",
  "Remove mod packs further down.": "Ta bort modpaket längre ner.",
  "Mod packs": "Modpaket",
  "CurseForge's Minecraft instances, each with its mods and worlds, played longest ago first. Packs played in the last 30 days start unticked.":
    "CurseForges Minecraft-instanser med sina moddar och världar, med det som spelades för längst sedan först. Paket som har spelats de senaste 30 dagarna är urbockade från början.",
  "The pack and its worlds are gone from CurseForge. Install the pack again to play it.":
    "Paketet och dess världar försvinner från CurseForge. Installera paketet igen för att spela det.",
  "Clips and recordings": "Klipp och inspelningar",
  "Clips and screenshots from the Xbox Game Bar and recordings from Steam, oldest first. Those from the last 30 days start unticked.":
    "Klipp och skärmbilder från Xbox Game Bar och inspelningar från Steam, äldst först. De från de senaste 30 dagarna är urbockade från början.",
  "The clips and recordings are gone. Keep any you want before cleaning.":
    "Klippen och inspelningarna försvinner. Spara dem du vill ha innan du rensar.",
  "Show Games": "Visa Spel",
  "Installed games, mod packs and recorded clips.":
    "Installerade spel, modpaket och inspelade klipp.",

  "Updating… {percent}%": "Uppdaterar … {percent} %",
  "Update failed. Try again": "Uppdateringen misslyckades. Försök igen",
  "Update to {version}": "Uppdatera till {version}",
  "Downloads the new version and restarts the app.":
    "Laddar ner den nya versionen och startar om appen.",
  "Check for updates": "Leta efter uppdateringar",
  "Looks for a new version on GitHub at start-up. Nothing is downloaded until you click Update.":
    "Letar efter en ny version på GitHub när appen startar. Inget laddas ner förrän du klickar på Uppdatera.",
  Updates: "Uppdateringar",
  // Settings
  Appearance: "Utseende",
  Theme: "Tema",
  System: "System",
  Light: "Ljust",
  Dark: "Mörkt",
  Language: "Språk",
  "Interface font": "Typsnitt i gränssnittet",
  "Font for paths": "Typsnitt för sökvägar",
  "Interface scale": "Gränssnittets storlek",
  "Zoom the whole interface.": "Zooma hela gränssnittet.",
  Custom: "Eget",
  "Keep for": "Behåll i",
  "Expired items are removed at start-up and once an hour while Ploof runs.":
    "Det som har gått ut tas bort vid start och en gång i timmen medan Ploof körs.",
  Immediately: "Inte alls",
  "7 days": "7 dagar",
  "30 days": "30 dagar",
  "Up to a size": "Upp till en storlek",
  "Largest size (GB)": "Största storlek (GB)",
  "Categories that rebuild themselves can skip quarantine and be removed straight away.":
    "Kategorier som byggs upp igen av sig själva kan hoppa över karantänen och tas bort direkt.",
  "Skip quarantine": "Hoppa över karantän",
  "History & data": "Historik och data",
  "Data folder": "Datamapp",
  Open: "Öppna",

  // Relative times
  "just now": "nyss",
  "{n} min ago": "för {n} min sedan",
  "{n} h ago": "för {n} h sedan",
  yesterday: "i går",
  "{n} days ago": "för {n} dagar sedan",
  "{n} months ago": "för {n} månader sedan",
  "{n} years ago": "för {n} år sedan",

  // Examples in i18n/index.ts
  "{n} files": "{n} filer",
};
