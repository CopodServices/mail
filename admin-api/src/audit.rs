//! Writing the audit trail. A failed write is logged, never surfaced: the
//! change it describes has already happened.

use crate::auth::Admin;
use crate::db::audit_log;
use chrono::Utc;
use sea_orm::{ActiveModelTrait, DatabaseConnection, Set};
use serde_json::Value;
use uuid::Uuid;

pub async fn record(
    db: &DatabaseConnection,
    actor: &str,
    ip: Option<&str>,
    action: &str,
    target: &str,
    detail: Option<Value>,
) {
    let row = audit_log::ActiveModel {
        id: Set(Uuid::now_v7()),
        actor: Set(actor.to_string()),
        action: Set(action.to_string()),
        target: Set(target.to_string()),
        detail: Set(detail),
        ip: Set(ip.map(str::to_string)),
        created_at: Set(Utc::now()),
    };
    if let Err(err) = row.insert(db).await {
        tracing::error!(error = %err, action, target, "failed to write the audit log");
    }
}

/// Records an action taken by a signed-in admin.
pub async fn by(
    db: &DatabaseConnection,
    admin: &Admin,
    action: &str,
    target: &str,
    detail: Option<Value>,
) {
    record(
        db,
        &admin.username,
        admin.ip.as_deref(),
        action,
        target,
        detail,
    )
    .await;
}
