//! The admin service's own tables. They live in the admin database, never in
//! the mail database.

pub mod admin_user;
pub mod admin_user_domain;
pub mod audit_log;
