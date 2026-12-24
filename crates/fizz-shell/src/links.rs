//! Opening links in the user's browser or mail program. Only web and mail links are opened, so a
//! link in a note, a document or terminal output cannot start a program or open a file.

use tauri::{AppHandle, Runtime, Url};
use tauri_plugin_opener::OpenerExt;

/// The errors from opening a link. The messages are in English, and the app translates them.
#[derive(Debug, thiserror::Error, PartialEq)]
pub enum LinkError {
    #[error("Invalid link")]
    Invalid,
    #[error("This kind of link is not supported.")]
    Unsupported,
    #[error("{0}")]
    Open(String),
}

/// Checks that `url` is an http, https or mailto link.
pub fn check(url: &str) -> Result<Url, LinkError> {
    let parsed = Url::parse(url).map_err(|_| LinkError::Invalid)?;
    match parsed.scheme() {
        "https" | "http" | "mailto" => Ok(parsed),
        _ => Err(LinkError::Unsupported),
    }
}

/// Opens `url` with the program Windows uses for it, after checking it.
pub fn open<R: Runtime>(app: &AppHandle<R>, url: &str) -> Result<(), LinkError> {
    check(url)?;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| LinkError::Open(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opens_web_and_mail_links() {
        for url in [
            "https://example.com/a?b=c",
            "http://localhost:1420",
            "mailto:a@example.com",
        ] {
            assert!(check(url).is_ok(), "{url}");
        }
    }

    #[test]
    fn refuses_other_links() {
        for url in [
            "file:///C:/Windows/System32/calc.exe",
            "javascript:alert(1)",
            "ms-settings:privacy",
            "C:\\Windows\\notepad.exe",
        ] {
            assert_eq!(check(url).unwrap_err(), LinkError::Unsupported, "{url}");
        }
        for url in ["", "example.com", "not a link"] {
            assert_eq!(check(url).unwrap_err(), LinkError::Invalid, "{url}");
        }
    }
}
