//! Reading and writing files the user picked through a file dialog.

use crate::error::{AppError, AppResult};

const MAX_READ: u64 = 50 * 1024 * 1024;

#[tauri::command]
pub async fn file_read_text(path: String) -> AppResult<String> {
    let meta = tokio::fs::metadata(&path).await?;
    if meta.len() > MAX_READ {
        return Err(AppError::Invalid("The file is larger than 50 MB.".into()));
    }
    let bytes = tokio::fs::read(&path).await?;
    String::from_utf8(bytes).map_err(|_| AppError::Invalid("The file is not valid UTF-8 text.".into()))
}

#[tauri::command]
pub async fn file_write_text(path: String, content: String) -> AppResult<()> {
    tokio::fs::write(&path, content).await?;
    Ok(())
}
