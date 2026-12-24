use serde::{Serialize, Serializer, ser::SerializeStruct};

/// The error every command returns, sent to the interface as `{ kind, message }`. The interface
/// translates the message.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("{0}")]
    Invalid(String),
    #[error("Scan this category again before cleaning it.")]
    NotScanned,
    #[error("This item is no longer in quarantine.")]
    NotInQuarantine,
    #[error("Something already exists where the item was.")]
    OriginalExists,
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
            AppError::NotScanned => "notScanned",
            AppError::NotInQuarantine => "notFound",
            AppError::OriginalExists => "exists",
            AppError::Io(e) if e.kind() == std::io::ErrorKind::PermissionDenied => "permission",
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

impl From<fizz_core::Error> for AppError {
    fn from(e: fizz_core::Error) -> Self {
        match e {
            fizz_core::Error::Invalid(message) => AppError::Invalid(message),
            fizz_core::Error::Io(e) => AppError::Io(e),
            fizz_core::Error::Db(e) => AppError::Db(e),
        }
    }
}

impl From<crate::quarantine::Error> for AppError {
    fn from(e: crate::quarantine::Error) -> Self {
        use crate::quarantine::Error;
        match e {
            Error::Db(e) => AppError::Db(e),
            Error::Io(e) => AppError::Io(e),
            Error::NotInQuarantine => AppError::NotInQuarantine,
            Error::OriginalExists(_) => AppError::OriginalExists,
        }
    }
}

pub type AppResult<T> = Result<T, AppError>;
