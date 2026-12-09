use chrono::Utc;
use sea_orm::entity::prelude::*;

/// A role given to a mailbox, for every domain or a list of them.
#[derive(Clone, Debug, PartialEq, DeriveEntityModel)]
#[sea_orm(table_name = "role_grants")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: Uuid,
    pub mailbox_id: Uuid,
    pub role_id: Uuid,
    pub all_domains: bool,
    /// A JSON array of lowercase domain names; unused with `all_domains`.
    #[sea_orm(column_type = "JsonBinary")]
    pub domains: Json,
    pub granted_by: Option<Uuid>,
    pub created_at: chrono::DateTime<Utc>,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}
