use chrono::Utc;
use sea_orm::entity::prelude::*;

/// An operator who signs in to the admin panel. Separate from mailbox users:
/// an admin owns no mail, and a mailbox password never opens the panel.
#[derive(Clone, Debug, PartialEq, DeriveEntityModel)]
#[sea_orm(table_name = "admin_users")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: Uuid,
    #[sea_orm(unique)]
    pub username: String,
    /// argon2id hash.
    pub password_hash: String,
    pub active: bool,
    /// "master" or "sub"; see `crate::auth::Role`.
    pub role: String,
    pub last_login_at: Option<chrono::DateTime<Utc>>,
    pub created_at: chrono::DateTime<Utc>,
    pub updated_at: chrono::DateTime<Utc>,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}
