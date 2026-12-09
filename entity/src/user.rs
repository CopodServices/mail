use chrono::Utc;
use sea_orm::entity::prelude::*;

/// Someone who can sign in and hold permissions. Every mailbox belongs to one
/// user (its address is the login); a user may also stand alone, with no
/// mailbox and no access to webmail.
#[derive(Clone, Debug, PartialEq, DeriveEntityModel)]
#[sea_orm(table_name = "users")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: Uuid,
    #[sea_orm(unique)]
    pub login: String,
    /// The argon2 hash of the password: the one credential for sign-in, IMAP,
    /// POP3 and SMTP submission.
    pub password_hash: String,
    pub active: bool,
    pub display_name: Option<String>,
    pub created_at: chrono::DateTime<Utc>,
    pub updated_at: chrono::DateTime<Utc>,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}
