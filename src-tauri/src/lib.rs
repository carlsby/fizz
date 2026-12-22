use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, path::Path, sync::Mutex};
use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Folder {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Note {
    pub id: String,
    pub title: String,
    pub body: String,
    pub folder_id: Option<String>,
    pub favorite: bool,
    pub trashed: bool,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Snapshot {
    pub version: u32,
    pub folders: Vec<Folder>,
    pub notes: Vec<Note>,
}
pub struct Database(Mutex<Connection>);

fn validate_folder(folder: &Folder) -> Result<(), String> {
    if folder.id.is_empty()
        || folder.id.len() > 100
        || folder.name.trim().is_empty()
        || folder.name.chars().count() > 80
    {
        return Err("Mappnamnet måste innehålla 1–80 tecken.".into());
    }
    Ok(())
}

fn validate_note(note: &Note) -> Result<(), String> {
    if note.id.is_empty()
        || note.id.len() > 100
        || note.title.chars().count() > 300
        || note.body.len() > 2_000_000
    {
        return Err("Anteckningen är för stor eller har ett ogiltigt id.".into());
    }
    if note.created_at < 0 || note.updated_at < 0 {
        return Err("Ogiltigt datum.".into());
    }
    Ok(())
}

fn write_note(connection: &Connection, note: &Note, insert_only: bool) -> Result<(), String> {
    validate_note(note)?;
    let sql = if insert_only {
        "INSERT INTO notes (id,title,body,folder_id,favorite,trashed,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)"
    } else {
        "INSERT INTO notes (id,title,body,folder_id,favorite,trashed,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8) ON CONFLICT(id) DO UPDATE SET title=excluded.title,body=excluded.body,folder_id=excluded.folder_id,favorite=excluded.favorite,trashed=excluded.trashed,updated_at=excluded.updated_at"
    };
    connection
        .execute(
            sql,
            params![
                note.id,
                note.title,
                note.body,
                note.folder_id,
                note.favorite,
                note.trashed,
                note.created_at,
                note.updated_at
            ],
        )
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn import_into(connection: &mut Connection, data: Snapshot) -> Result<(), String> {
    if data.version != 2 || data.notes.len() > 20_000 || data.folders.len() > 2_000 {
        return Err("Säkerhetskopian stöds inte eller är för stor.".into());
    }
    let transaction = connection.transaction().map_err(|e| e.to_string())?;
    for folder in data.folders {
        validate_folder(&folder)?;
        transaction
            .execute(
                "INSERT INTO folders (id,name) VALUES (?1,?2)",
                params![folder.id, folder.name.trim()],
            )
            .map_err(|e| e.to_string())?;
    }
    for note in data.notes {
        write_note(&transaction, &note, true)?;
    }
    transaction.commit().map_err(|e| e.to_string())
}

fn initialize(connection: &Connection) -> Result<(), String> {
    connection
        .execute_batch(
            "PRAGMA foreign_keys=ON;
         PRAGMA journal_mode=WAL;
         CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
         CREATE TABLE IF NOT EXISTS folders (id TEXT PRIMARY KEY, name TEXT NOT NULL);
         CREATE TABLE IF NOT EXISTS notes (
           id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL,
           folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
           favorite INTEGER NOT NULL DEFAULT 0, trashed INTEGER NOT NULL DEFAULT 0,
           created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
         );
         CREATE INDEX IF NOT EXISTS notes_folder ON notes(folder_id,trashed,updated_at);
         CREATE INDEX IF NOT EXISTS notes_favorite ON notes(favorite,trashed);",
        )
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn read_snapshot(connection: &Connection) -> Result<Snapshot, String> {
    let mut statement = connection
        .prepare("SELECT id,name FROM folders ORDER BY rowid")
        .map_err(|e| e.to_string())?;
    let folders = statement
        .query_map([], |r| {
            Ok(Folder {
                id: r.get(0)?,
                name: r.get(1)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let mut statement = connection.prepare("SELECT id,title,body,folder_id,favorite,trashed,created_at,updated_at FROM notes ORDER BY updated_at DESC").map_err(|e| e.to_string())?;
    let notes = statement
        .query_map([], |r| {
            Ok(Note {
                id: r.get(0)?,
                title: r.get(1)?,
                body: r.get(2)?,
                folder_id: r.get(3)?,
                favorite: r.get(4)?,
                trashed: r.get(5)?,
                created_at: r.get(6)?,
                updated_at: r.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(Snapshot {
        version: 2,
        folders,
        notes,
    })
}

#[tauri::command]
fn get_snapshot(db: State<Database>) -> Result<Snapshot, String> {
    let connection = db.0.lock().map_err(|e| e.to_string())?;
    read_snapshot(&connection)
}

#[tauri::command]
fn save_note(db: State<Database>, note: Note) -> Result<(), String> {
    let connection = db.0.lock().map_err(|e| e.to_string())?;
    write_note(&connection, &note, false)
}

#[tauri::command]
fn save_folder(db: State<Database>, folder: Folder) -> Result<(), String> {
    validate_folder(&folder)?;
    db.0.lock().map_err(|e| e.to_string())?.execute("INSERT INTO folders(id,name) VALUES (?1,?2) ON CONFLICT(id) DO UPDATE SET name=excluded.name", params![folder.id,folder.name.trim()]).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn delete_folder(db: State<Database>, id: String) -> Result<(), String> {
    db.0.lock()
        .map_err(|e| e.to_string())?
        .execute("DELETE FROM folders WHERE id=?1", [id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn delete_note(db: State<Database>, id: String) -> Result<(), String> {
    db.0.lock()
        .map_err(|e| e.to_string())?
        .execute("DELETE FROM notes WHERE id=?1 AND trashed=1", [id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn import_backup(db: State<Database>, data: Snapshot) -> Result<(), String> {
    let mut connection = db.0.lock().map_err(|e| e.to_string())?;
    import_into(&mut connection, data)
}

async fn save_export(
    app: tauri::AppHandle,
    content: String,
    name: String,
    extension: &'static str,
) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let destination = app
            .dialog()
            .file()
            .set_file_name(name)
            .add_filter("Noot", &[extension])
            .blocking_save_file();
        match destination {
            None => Ok(None),
            Some(file) => {
                let path = file.into_path().map_err(|e| e.to_string())?;
                std::fs::write(&path, content).map_err(|e| e.to_string())?;
                Ok(Some(path.to_string_lossy().to_string()))
            }
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn export_backup(
    app: tauri::AppHandle,
    db: State<'_, Database>,
) -> Result<Option<String>, String> {
    let content = {
        let connection = db.0.lock().map_err(|e| e.to_string())?;
        serde_json::to_string_pretty(&read_snapshot(&connection)?).map_err(|e| e.to_string())?
    };
    save_export(app, content, "noot-backup.json".into(), "json").await
}

#[tauri::command]
async fn export_note(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    id: String,
) -> Result<Option<String>, String> {
    let (title, body): (String, String) =
        db.0.lock()
            .map_err(|e| e.to_string())?
            .query_row("SELECT title,body FROM notes WHERE id=?1", [id], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .map_err(|e| e.to_string())?;
    let content = if title.trim().is_empty() {
        format!("{body}\n")
    } else {
        format!("# {}\n\n{body}\n", title.trim())
    };
    save_export(app, content, format!("{}.md", file_name(&title)), "md").await
}

/// Turns a title into a valid file name on Windows, macOS and Linux.
fn file_name(title: &str) -> String {
    let cleaned: String = title
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '-',
            c if c.is_control() => ' ',
            c => c,
        })
        .collect();
    let cleaned = cleaned
        .trim()
        .trim_end_matches(['.', ' '])
        .chars()
        .take(80)
        .collect::<String>();
    let reserved = [
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "LPT1", "LPT2", "LPT3",
    ];
    if cleaned.is_empty() || reserved.contains(&cleaned.to_uppercase().as_str()) {
        "anteckning".into()
    } else {
        cleaned
    }
}

const LEGACY_FILES: [&str; 4] = ["folders.db", "categories.db", "tasks.db", "paintings.db"];

fn read_legacy_dir(dir: &Path) -> Result<Option<HashMap<String, String>>, String> {
    if !dir.join("categories.db").is_file() || !dir.join("tasks.db").is_file() {
        return Ok(None);
    }
    let mut files = HashMap::new();
    for name in LEGACY_FILES {
        let path = dir.join(name);
        if !path.is_file() {
            continue;
        }
        let size = std::fs::metadata(&path).map_err(|e| e.to_string())?.len();
        if size > 50_000_000 {
            return Err(format!("{name} är större än 50 MB."));
        }
        let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
        files.insert(
            name.to_string(),
            String::from_utf8_lossy(&bytes).into_owned(),
        );
    }
    Ok(Some(files))
}

/// Reads the old Noot's NeDB files from %APPDATA%/Noot/Noot_save without changing them.
#[tauri::command]
fn read_legacy_noot(app: tauri::AppHandle) -> Result<Option<HashMap<String, String>>, String> {
    let base = app.path().data_dir().map_err(|e| e.to_string())?;
    for name in ["Noot", "noot"] {
        if let Some(files) = read_legacy_dir(&base.join(name).join("Noot_save"))? {
            return Ok(Some(files));
        }
    }
    Ok(None)
}

#[tauri::command]
fn open_link(app: tauri::AppHandle, url: String) -> Result<(), String> {
    let parsed = tauri::Url::parse(&url).map_err(|_| "Ogiltig länk".to_string())?;
    if !matches!(parsed.scheme(), "https" | "http" | "mailto") {
        return Err("Den här länktypen stöds inte.".into());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| e.to_string())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let directory = app.path().app_data_dir()?;
            std::fs::create_dir_all(&directory)?;
            let connection = Connection::open(directory.join("noot.sqlite3"))?;
            connection.busy_timeout(std::time::Duration::from_secs(5))?;
            initialize(&connection).map_err(std::io::Error::other)?;
            app.manage(Database(Mutex::new(connection)));
            // The window is created here ("create": false in tauri.conf.json) because
            // clipboard access cannot be enabled in the config. Without it, WebView2
            // may refuse to paste from the context menu.
            let window = &app.config().app.windows[0];
            tauri::WebviewWindowBuilder::from_config(app.handle(), window)?
                .enable_clipboard_access()
                .build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_snapshot,
            save_note,
            save_folder,
            delete_folder,
            delete_note,
            import_backup,
            export_backup,
            export_note,
            read_legacy_noot,
            open_link
        ])
        .run(tauri::generate_context!())
        .expect("Noot could not start");
}

#[cfg(test)]
mod tests {
    use super::*;
    fn database() -> Connection {
        let c = Connection::open_in_memory().unwrap();
        initialize(&c).unwrap();
        c.execute("INSERT INTO folders (id,name) VALUES ('home','Hem')", [])
            .unwrap();
        for id in ["first", "second"] {
            let note = Note {
                id: id.into(),
                title: "Rubrik".into(),
                body: "Innehåll".into(),
                folder_id: Some("home".into()),
                favorite: false,
                trashed: false,
                created_at: 1000,
                updated_at: 1000,
            };
            write_note(&c, &note, true).unwrap();
        }
        c
    }
    #[test]
    fn deleting_folder_preserves_notes_and_content() {
        let c = database();
        c.execute("DELETE FROM folders WHERE id='home'", [])
            .unwrap();
        let snapshot = read_snapshot(&c).unwrap();
        let note = snapshot.notes.iter().find(|n| n.id == "first").unwrap();
        assert!(note.folder_id.is_none());
        assert!(note.body.contains("Innehåll"));
    }
    #[test]
    fn invalid_import_rolls_back_every_record() {
        let mut c = database();
        let before = read_snapshot(&c).unwrap();
        let mut note = before.notes[0].clone();
        note.id = "imported".into();
        note.folder_id = Some("missing".into());
        assert!(import_into(
            &mut c,
            Snapshot {
                version: 2,
                folders: vec![Folder {
                    id: "new".into(),
                    name: "Ny".into()
                }],
                notes: vec![note]
            }
        )
        .is_err());
        let after = read_snapshot(&c).unwrap();
        assert_eq!(before.folders.len(), after.folders.len());
        assert_eq!(before.notes.len(), after.notes.len());
    }
    #[test]
    fn saving_one_note_preserves_others_and_creation_date() {
        let c = database();
        let before = read_snapshot(&c).unwrap();
        let mut note = before.notes[0].clone();
        let original_date = note.created_at;
        note.body = "Ändrad text 🦀".into();
        note.created_at = 1;
        write_note(&c, &note, false).unwrap();
        let after = read_snapshot(&c).unwrap();
        let saved = after.notes.iter().find(|n| n.id == note.id).unwrap();
        assert_eq!(saved.body, "Ändrad text 🦀");
        assert_eq!(saved.created_at, original_date);
        assert_eq!(before.notes.len(), after.notes.len());
    }
    #[test]
    fn export_file_names_are_safe() {
        assert_eq!(file_name("Möte: plan/idéer?"), "Möte- plan-idéer-");
        assert_eq!(file_name("  "), "anteckning");
        assert_eq!(file_name("con"), "anteckning");
        assert_eq!(file_name("slut..."), "slut");
    }
    #[test]
    fn legacy_reader_needs_categories_and_tasks() {
        let dir = std::env::temp_dir().join(format!("noot-legacy-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("tasks.db"), "{}").unwrap();
        assert!(read_legacy_dir(&dir).unwrap().is_none());
        std::fs::write(dir.join("categories.db"), "{\"_id\":\"a\"}").unwrap();
        let files = read_legacy_dir(&dir).unwrap().unwrap();
        assert_eq!(files.len(), 2);
        assert!(files["categories.db"].contains("_id"));
        std::fs::remove_dir_all(&dir).ok();
    }
    #[test]
    fn new_database_starts_empty() {
        let c = Connection::open_in_memory().unwrap();
        initialize(&c).unwrap();
        let snapshot = read_snapshot(&c).unwrap();
        assert!(snapshot.folders.is_empty());
        assert!(snapshot.notes.is_empty());
    }
    #[test]
    fn restarting_keeps_existing_data() {
        let c = database();
        initialize(&c).unwrap();
        let snapshot = read_snapshot(&c).unwrap();
        assert_eq!(snapshot.folders.len(), 1);
        assert_eq!(snapshot.notes.len(), 2);
    }
}
