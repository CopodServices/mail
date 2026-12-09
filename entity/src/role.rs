use chrono::Utc;
use sea_orm::entity::prelude::*;

/// A named set of permissions (see `mailcore::rbac`).
#[derive(Clone, Debug, PartialEq, DeriveEntityModel)]
#[sea_orm(table_name = "roles")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: Uuid,
    #[sea_orm(unique)]
    pub name: String,
    /// A JSON array of permission keys.
    #[sea_orm(column_type = "JsonBinary")]
    pub permissions: Json,
    /// The built-in master role: kept in step with the catalogue, never edited.
    pub system: bool,
    /// The mailbox that created it; a role may be edited by its owner.
    pub owner_mailbox_id: Option<Uuid>,
    pub created_at: chrono::DateTime<Utc>,
    pub updated_at: chrono::DateTime<Utc>,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}
