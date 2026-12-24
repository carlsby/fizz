use serde::{ser::SerializeStruct, Serialize, Serializer};

/// Error type returned by every Tauri command. Serialized as `{ kind, message }`
/// so the frontend can branch on `kind` (e.g. offer elevation on `permission`).
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("{0}")]
    Invalid(String),
    #[error("{0}")]
    NotFound(String),
    #[error("{0}")]
    Network(String),
    #[error("{0}")]
    Timeout(String),
    #[error("{0}")]
    Unsupported(String),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Database error: {0}")]
    Db(#[from] rusqlite::Error),
    #[error("{0}")]
    Other(String),
}

impl AppError {
    fn kind(&self) -> &'static str {
        match self {
            AppError::Invalid(_) => "invalid",
            AppError::NotFound(_) => "notFound",
            AppError::Network(_) => "network",
            AppError::Timeout(_) => "timeout",
            AppError::Unsupported(_) => "unsupported",
            AppError::Io(e) if e.kind() == std::io::ErrorKind::PermissionDenied => "permission",
            AppError::Io(e) if e.kind() == std::io::ErrorKind::NotFound => "notFound",
            AppError::Io(_) => "io",
            AppError::Db(_) => "db",
            AppError::Other(_) => "other",
        }
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let mut st = s.serialize_struct("AppError", 2)?;
        st.serialize_field("kind", self.kind())?;
        st.serialize_field("message", &self.to_string())?;
        st.end()
    }
}

impl From<reqwest::Error> for AppError {
    fn from(e: reqwest::Error) -> Self {
        if e.is_timeout() {
            AppError::Timeout(format!("Request timed out: {e}"))
        } else {
            AppError::Network(describe_reqwest(&e))
        }
    }
}

fn describe_reqwest(e: &reqwest::Error) -> String {
    use std::error::Error;
    let mut msg = e.to_string();
    let mut src = e.source();
    while let Some(s) = src {
        msg.push_str(": ");
        msg.push_str(&s.to_string());
        src = s.source();
    }
    msg
}

impl From<serde_json::Error> for AppError {
    fn from(e: serde_json::Error) -> Self {
        AppError::Invalid(format!("JSON error: {e}"))
    }
}

impl From<fizz_core::Error> for AppError {
    fn from(e: fizz_core::Error) -> Self {
        match e {
            fizz_core::Error::Invalid(message) => AppError::Invalid(message),
            fizz_core::Error::Io(e) => AppError::Io(e),
            fizz_core::Error::Db(e) => AppError::Db(e),
        }
    }
}

pub type AppResult<T> = Result<T, AppError>;

