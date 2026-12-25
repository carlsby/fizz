//! Valve's KeyValues text format, as in Steam's `libraryfolders.vdf` and `appmanifest_*.acf`:
//! quoted keys followed by a quoted value or a `{ … }` block.

use std::collections::HashMap;

#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Text(String),
    Block(Block),
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Block {
    /// The entries in the order they appear. Keys are compared without regard to case.
    pub entries: Vec<(String, Value)>,
}

impl Block {
    pub fn get(&self, key: &str) -> Option<&Value> {
        self.entries
            .iter()
            .find(|(k, _)| k.eq_ignore_ascii_case(key))
            .map(|(_, v)| v)
    }
    pub fn text(&self, key: &str) -> Option<&str> {
        match self.get(key)? {
            Value::Text(t) => Some(t),
            Value::Block(_) => None,
        }
    }
    pub fn block(&self, key: &str) -> Option<&Block> {
        match self.get(key)? {
            Value::Block(b) => Some(b),
            Value::Text(_) => None,
        }
    }
    /// The entries that are blocks.
    pub fn blocks(&self) -> impl Iterator<Item = (&str, &Block)> {
        self.entries.iter().filter_map(|(k, v)| match v {
            Value::Block(b) => Some((k.as_str(), b)),
            Value::Text(_) => None,
        })
    }
    /// The text entries as a map, for quick look-ups.
    #[allow(dead_code)]
    pub fn texts(&self) -> HashMap<&str, &str> {
        self.entries
            .iter()
            .filter_map(|(k, v)| match v {
                Value::Text(t) => Some((k.as_str(), t.as_str())),
                Value::Block(_) => None,
            })
            .collect()
    }
}

#[derive(Debug, PartialEq)]
enum Token {
    Text(String),
    Open,
    Close,
}

fn tokens(text: &str) -> Vec<Token> {
    let mut out = Vec::new();
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '{' => out.push(Token::Open),
            '}' => out.push(Token::Close),
            '"' => {
                let mut s = String::new();
                while let Some(c) = chars.next() {
                    match c {
                        '"' => break,
                        '\\' => match chars.next() {
                            Some('n') => s.push('\n'),
                            Some('t') => s.push('\t'),
                            Some(other) => s.push(other),
                            None => {}
                        },
                        other => s.push(other),
                    }
                }
                out.push(Token::Text(s));
            }
            '/' if chars.peek() == Some(&'/') => {
                for c in chars.by_ref() {
                    if c == '\n' {
                        break;
                    }
                }
            }
            c if c.is_whitespace() => {}
            c => {
                // An unquoted word.
                let mut s = String::from(c);
                while let Some(&n) = chars.peek() {
                    if n.is_whitespace() || n == '{' || n == '}' || n == '"' {
                        break;
                    }
                    s.push(n);
                    chars.next();
                }
                out.push(Token::Text(s));
            }
        }
    }
    out
}

/// Parses a document. What cannot be read is left out rather than failing the whole document.
pub fn parse(text: &str) -> Block {
    let tokens = tokens(text);
    let mut pos = 0;
    block(&tokens, &mut pos)
}

fn block(tokens: &[Token], pos: &mut usize) -> Block {
    let mut out = Block::default();
    while *pos < tokens.len() {
        match &tokens[*pos] {
            Token::Close => {
                *pos += 1;
                break;
            }
            Token::Open => {
                // A block without a key: read it and drop it.
                *pos += 1;
                block(tokens, pos);
            }
            Token::Text(key) => {
                *pos += 1;
                match tokens.get(*pos) {
                    Some(Token::Text(value)) => {
                        out.entries.push((key.clone(), Value::Text(value.clone())));
                        *pos += 1;
                    }
                    Some(Token::Open) => {
                        *pos += 1;
                        let inner = block(tokens, pos);
                        out.entries.push((key.clone(), Value::Block(inner)));
                    }
                    _ => {}
                }
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_nested_blocks_and_escapes() {
        let doc = parse(
            r#"
            "libraryfolders"
            {
                // a comment
                "0"
                {
                    "path"		"C:\\Games\\Steam"
                    "apps" { "105600" "803964902" }
                }
            }"#,
        );
        let root = doc.block("LibraryFolders").unwrap();
        let (key, lib) = root.blocks().next().unwrap();
        assert_eq!(key, "0");
        assert_eq!(lib.text("path"), Some(r"C:\Games\Steam"));
        assert_eq!(lib.block("apps").unwrap().text("105600"), Some("803964902"));
    }

    #[test]
    fn survives_broken_input() {
        let doc = parse(r#""a" { "b" "c" "d" "#);
        assert_eq!(doc.block("a").unwrap().text("b"), Some("c"));
    }
}
