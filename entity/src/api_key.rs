use chrono::Utc;
use sea_orm::entity::prelude::*;

/// A service credential made in the admin area. Only a hash is stored; the key
/// itself is shown once, when it is made.
#[derive(Clone, Debug, PartialEq, DeriveEntityModel)]
#[sea_orm(table_name = "api_keys")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: Uuid,
    pub name: String,
    /// The first characters of the key, to recognise it in a list.
    pub prefix: String,
    #[sea_orm(unique)]
    pub key_hash: String,
    pub role_id: Uuid,
    pub all_domains: bool,
    #[sea_orm(column_type = "JsonBinary")]
    pub domains: Json,
    pub created_by: Option<Uuid>,
    pub created_at: chrono::DateTime<Utc>,
    pub last_used_at: Option<chrono::DateTime<Utc>>,
    pub revoked_at: Option<chrono::DateTime<Utc>>,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}
