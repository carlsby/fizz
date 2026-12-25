//! Ploof's backend. Cleaners only find files; every file is checked by `protect` and moved or
//! removed by `quarantine`, which logs it in the database.

mod admin;
pub mod cleaners;
mod commands;
pub mod db;
mod drives;
mod error;
mod games;
pub mod protect;
pub mod quarantine;

use commands::AppState;
use parking_lot::Mutex;
use std::sync::Arc;
use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::all()
                        & !tauri_plugin_window_state::StateFlags::VISIBLE,
                )
                .build(),
        )
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            let file = dir.join("ploof.db");
            let state = AppState {
                ui_db: Mutex::new(db::open(&file)?),
                log_db: Mutex::new(db::open(&file)?),
                protector: protect::Protector::new(&protect::Rules::for_this_computer(&dir, &[])),
                registry: cleaners::registry(),
                context: cleaners::ScanContext::for_this_computer(),
                scans: Mutex::default(),
                games: Mutex::default(),
            };
            app.manage(Arc::new(state));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::kv_get,
            commands::kv_set,
            commands::kv_remove,
            commands::history_add,
            commands::history_list,
            commands::history_delete,
            commands::history_clear,
            commands::cleaners_list,
            commands::cleaner_scan,
            commands::cleaner_clean,
            commands::quarantine_size,
            commands::quarantine_cleans,
            commands::quarantine_restore,
            commands::quarantine_empty,
            commands::quarantine_expire,
            commands::drives_list,
            commands::default_project_roots,
            commands::is_elevated,
            commands::restart_as_admin,
            commands::games_list,
            commands::game_uninstall,
            commands::game_open_folder,
            commands::app_info,
            commands::open_data_dir,
            commands::open_link,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Ploof");
}
