//! Ploof's backend. Cleaners only find files; every file is checked by `protect` and moved or
//! removed by `quarantine`, which logs it in the database.

pub mod cleaners;
pub mod db;
pub mod protect;
pub mod quarantine;
