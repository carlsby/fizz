//! Shared core for the Fizz apps: SQLite storage, settings, logging and paths
//! under `%APPDATA%`.
//!
//! The app passes in its own data folder and tables; nothing in here knows
//! which app it runs in, and nothing here depends on Tauri. Each app wraps
//! these functions in its own Tauri commands.

pub mod error;
pub mod history;
pub mod kv;
pub mod store;

pub use error::{Error, Result};
