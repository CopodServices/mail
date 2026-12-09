use chrono::Utc;
use sea_orm::entity::prelude::*;

/// One change made through the admin area: who did what to which object.
#[derive(Clone, Debug, PartialEq, DeriveEntityModel)]
#[sea_orm(table_name = "audit_logs")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: Uuid,
    /// The mailbox address or API key name behind the change.
    pub actor: String,
    /// A dotted verb such as `mailbox.create` or `role.update`.
    pub action: String,
    /// The object the action touched: a domain, an address, a role, ...
    pub target: String,
    /// The domain the target belongs to, when it has one; lets a domain-scoped
    /// admin read only their own trail.
    pub domain: Option<String>,
    #[sea_orm(column_type = "JsonBinary", nullable)]
    pub detail: Option<Json>,
    pub ip: Option<String>,
    pub created_at: chrono::DateTime<Utc>,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}
