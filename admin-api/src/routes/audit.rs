use crate::auth::Admin;
use crate::db::audit_log;
use crate::error::{ApiError, ListResponse, bad_request, db_error};
use crate::state::AppState;
use axum::extract::{Query, State};
use axum::response::{IntoResponse, Response};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use chrono::{DateTime, Utc};
use sea_orm::sea_query::Expr;
use sea_orm::sea_query::extension::postgres::PgExpr;
use sea_orm::{ColumnTrait, Condition, EntityTrait, QueryFilter, QueryOrder, QuerySelect};
use serde::{Deserialize, Serialize};
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

const DEFAULT_LIMIT: u64 = 50;
const MAX_LIMIT: u64 = 200;

#[derive(Debug, Serialize, ToSchema)]
pub struct AuditEntry {
    pub id: Uuid,
    pub actor: String,
    pub action: String,
    pub target: String,
    #[schema(value_type = Option<Object>)]
    pub detail: Option<serde_json::Value>,
    pub ip: Option<String>,
    pub created_at: DateTime<Utc>,
}

impl From<audit_log::Model> for AuditEntry {
    fn from(model: audit_log::Model) -> Self {
        Self {
            id: model.id,
            actor: model.actor,
            action: model.action,
            target: model.target,
            detail: model.detail,
            ip: model.ip,
            created_at: model.created_at,
        }
    }
}

#[derive(Debug, Deserialize, IntoParams)]
pub struct AuditQuery {
    /// Only this admin's entries.
    pub actor: Option<String>,
    /// An action, or a prefix ending in a dot such as `mailbox.`.
    pub action: Option<String>,
    /// Matches the target (case-insensitive substring).
    pub q: Option<String>,
    /// Page size, at most 200 (default 50).
    pub limit: Option<u64>,
    /// The next_cursor of the previous page.
    pub cursor: Option<String>,
}

pub fn encode_cursor(created_at: DateTime<Utc>, id: Uuid) -> String {
    URL_SAFE_NO_PAD.encode(format!("{}.{id}", created_at.timestamp_micros()))
}

pub fn decode_cursor(value: &str) -> Option<(DateTime<Utc>, Uuid)> {
    let text = String::from_utf8(URL_SAFE_NO_PAD.decode(value).ok()?).ok()?;
    let (micros, id) = text.split_once('.')?;
    Some((
        DateTime::from_timestamp_micros(micros.parse().ok()?)?,
        Uuid::parse_str(id).ok()?,
    ))
}

fn escape_like(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for ch in value.chars() {
        if matches!(ch, '%' | '_' | '\\') {
            out.push('\\');
        }
        out.push(ch);
    }
    out
}

/// The audit trail, newest first and keyset-paged.
#[utoipa::path(
    get,
    path = "/api/audit",
    tag = "audit",
    params(AuditQuery),
    responses(
        (status = 200, description = "Audit entries", body = ListResponse<AuditEntry>),
        (status = 400, description = "Malformed cursor")
    )
)]
pub async fn list_audit(
    State(state): State<AppState>,
    admin: Admin,
    Query(query): Query<AuditQuery>,
) -> Result<Response, ApiError> {
    admin.require_master()?;
    let limit = query.limit.unwrap_or(DEFAULT_LIMIT).clamp(1, MAX_LIMIT);
    let mut filter = Condition::all();
    if let Some(actor) = query
        .actor
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
    {
        filter = filter.add(audit_log::Column::Actor.eq(actor.to_ascii_lowercase()));
    }
    if let Some(action) = query
        .action
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
    {
        filter = if action.ends_with('.') {
            filter.add(audit_log::Column::Action.starts_with(action))
        } else {
            filter.add(audit_log::Column::Action.eq(action))
        };
    }
    if let Some(needle) = query.q.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
        filter = filter
            .add(Expr::col(audit_log::Column::Target).ilike(format!("%{}%", escape_like(needle))));
    }
    if let Some(cursor) = query.cursor.as_deref().filter(|v| !v.is_empty()) {
        let (created_at, id) =
            decode_cursor(cursor).ok_or_else(|| bad_request("Malformed cursor"))?;
        filter = filter.add(
            Condition::any()
                .add(audit_log::Column::CreatedAt.lt(created_at))
                .add(
                    Condition::all()
                        .add(audit_log::Column::CreatedAt.eq(created_at))
                        .add(audit_log::Column::Id.lt(id)),
                ),
        );
    }

    let mut rows = audit_log::Entity::find()
        .filter(filter)
        .order_by_desc(audit_log::Column::CreatedAt)
        .order_by_desc(audit_log::Column::Id)
        .limit(limit + 1)
        .all(&state.db)
        .await
        .map_err(db_error)?;
    let next_cursor = if rows.len() as u64 > limit {
        rows.truncate(limit as usize);
        rows.last().map(|row| encode_cursor(row.created_at, row.id))
    } else {
        None
    };
    Ok(ListResponse::page(
        rows.into_iter().map(AuditEntry::from).collect(),
        limit,
        next_cursor,
    )
    .into_response())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_cursor_round_trips() {
        let at = DateTime::from_timestamp_micros(1_765_000_000_000_001).unwrap();
        let id = Uuid::now_v7();
        assert_eq!(decode_cursor(&encode_cursor(at, id)), Some((at, id)));
        assert_eq!(decode_cursor("%%%"), None);
    }
}
