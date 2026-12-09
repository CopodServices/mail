//! Operator-only views the admin service reads through this API: instance
//! statistics, the outbound queue and the spam engine's effective
//! configuration. Each route needs its own (global) permission.

use crate::access::{self, ClientIp};
use crate::api::{
    ApiError, DataResponse, ListResponse, Principal, bad_request, db_error, not_found,
};
use crate::state::AppState;
use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use chrono::{DateTime, Utc};
use entity::message;
use entity::outbound_job::{self, JobStatus};
use sea_orm::sea_query::Expr;
use sea_orm::sea_query::extension::postgres::PgExpr;
use sea_orm::{
    ColumnTrait, Condition, ConnectionTrait, DatabaseBackend, EntityTrait, PaginatorTrait,
    QueryFilter, QueryOrder, QuerySelect, Statement,
};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use utoipa::{IntoParams, ToSchema};
use utoipa_axum::router::OpenApiRouter;
use uuid::Uuid;

/// The reason recorded on a job the operator cancelled.
pub const CANCELLED_REASON: &str = "Cancelled by the operator";

const DEFAULT_QUEUE_LIMIT: u64 = 50;
const MAX_QUEUE_LIMIT: u64 = 200;

pub fn router() -> OpenApiRouter<AppState> {
    use utoipa_axum::routes;
    OpenApiRouter::new()
        .routes(routes!(get_stats))
        .routes(routes!(list_queue))
        .routes(routes!(retry_job))
        .routes(routes!(cancel_job))
        .routes(routes!(get_spam_engine))
}

// ---------------------------------------------------------------------------
// Statistics
// ---------------------------------------------------------------------------

#[derive(Debug, Serialize, ToSchema)]
pub struct QueueCounts {
    pub pending: i64,
    pub sending: i64,
    pub sent: i64,
    pub failed: i64,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct StatsResponse {
    pub domains: i64,
    pub active_domains: i64,
    pub mailboxes: i64,
    pub active_mailboxes: i64,
    /// Bytes stored across every mailbox.
    pub storage_bytes: i64,
    pub messages: i64,
    /// Inbound messages the spam filter or a DMARC quarantine policy held back.
    pub quarantined: i64,
    /// Inbound messages stored in the last 24 hours and the last 7 days.
    pub received_24h: i64,
    pub received_7d: i64,
    /// Outbound jobs the relay accepted in the last 24 hours and the last 7 days.
    pub delivered_24h: i64,
    pub delivered_7d: i64,
    /// Outbound jobs that gave up in the last 24 hours.
    pub failed_24h: i64,
    pub queue: QueueCounts,
}

const STATS_SQL: &str = "SELECT \
    (SELECT count(*) FROM domains) AS domains, \
    (SELECT count(*) FROM domains WHERE active) AS active_domains, \
    (SELECT count(*) FROM mailboxes) AS mailboxes, \
    (SELECT count(*) FROM mailboxes WHERE active) AS active_mailboxes, \
    (SELECT COALESCE(SUM(used_bytes), 0)::bigint FROM mailboxes) AS storage_bytes, \
    (SELECT count(*) FROM messages) AS messages, \
    (SELECT count(*) FROM messages WHERE status = 'quarantined') AS quarantined, \
    (SELECT count(*) FROM messages WHERE direction = 'inbound' \
        AND received_at > now() - interval '24 hours') AS received_24h, \
    (SELECT count(*) FROM messages WHERE direction = 'inbound' \
        AND received_at > now() - interval '7 days') AS received_7d, \
    (SELECT count(*) FROM outbound_jobs WHERE status = 'sent' \
        AND updated_at > now() - interval '24 hours') AS delivered_24h, \
    (SELECT count(*) FROM outbound_jobs WHERE status = 'sent' \
        AND updated_at > now() - interval '7 days') AS delivered_7d, \
    (SELECT count(*) FROM outbound_jobs WHERE status = 'failed' \
        AND updated_at > now() - interval '24 hours') AS failed_24h, \
    (SELECT count(*) FROM outbound_jobs WHERE status = 'pending') AS queue_pending, \
    (SELECT count(*) FROM outbound_jobs WHERE status = 'sending') AS queue_sending, \
    (SELECT count(*) FROM outbound_jobs WHERE status = 'sent') AS queue_sent, \
    (SELECT count(*) FROM outbound_jobs WHERE status = 'failed') AS queue_failed";

/// Instance-wide totals for the admin dashboard, read in one round trip.
#[utoipa::path(
    get,
    path = "/api/stats",
    tag = "operator",
    responses(
        (status = 200, description = "Instance statistics", body = DataResponse<StatsResponse>),
        (status = 403, description = "Not the operator")
    )
)]
pub async fn get_stats(
    State(state): State<AppState>,
    principal: Principal,
) -> Result<Response, ApiError> {
    principal.require(&state, "stats.read", None).await?;
    let row = state
        .db
        .query_one_raw(Statement::from_string(DatabaseBackend::Postgres, STATS_SQL))
        .await
        .map_err(db_error)?
        .ok_or_else(|| db_error("the statistics query returned no row"))?;
    let get = |column: &str| -> Result<i64, ApiError> { row.try_get("", column).map_err(db_error) };

    let stats = StatsResponse {
        domains: get("domains")?,
        active_domains: get("active_domains")?,
        mailboxes: get("mailboxes")?,
        active_mailboxes: get("active_mailboxes")?,
        storage_bytes: get("storage_bytes")?,
        messages: get("messages")?,
        quarantined: get("quarantined")?,
        received_24h: get("received_24h")?,
        received_7d: get("received_7d")?,
        delivered_24h: get("delivered_24h")?,
        delivered_7d: get("delivered_7d")?,
        failed_24h: get("failed_24h")?,
        queue: QueueCounts {
            pending: get("queue_pending")?,
            sending: get("queue_sending")?,
            sent: get("queue_sent")?,
            failed: get("queue_failed")?,
        },
    };
    Ok(Json(DataResponse { data: stats }).into_response())
}

// ---------------------------------------------------------------------------
// Outbound queue
// ---------------------------------------------------------------------------

#[derive(Debug, Serialize, ToSchema)]
pub struct QueueJobResponse {
    pub id: Uuid,
    pub mailbox_id: Option<Uuid>,
    pub envelope_from: String,
    #[schema(value_type = Vec<String>)]
    pub recipients: serde_json::Value,
    pub message_id: Option<String>,
    /// The subject of the sender's own copy, when the job carries one.
    pub subject: Option<String>,
    /// pending, sending, sent or failed.
    pub status: String,
    pub attempts: i32,
    pub next_attempt_at: DateTime<Utc>,
    pub last_error: Option<String>,
    /// Whether the job is a scheduled send waiting for its time.
    pub scheduled: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl QueueJobResponse {
    fn new(job: outbound_job::Model, subject: Option<String>) -> Self {
        Self {
            id: job.id,
            mailbox_id: job.mailbox_id,
            envelope_from: job.envelope_from,
            recipients: job.recipients,
            message_id: job.message_id,
            subject,
            status: status_name(&job.status).to_string(),
            attempts: job.attempts,
            next_attempt_at: job.next_attempt_at,
            last_error: job.last_error,
            scheduled: job.scheduled_message_id.is_some(),
            created_at: job.created_at,
            updated_at: job.updated_at,
        }
    }
}

fn status_name(status: &JobStatus) -> &'static str {
    match status {
        JobStatus::Pending => "pending",
        JobStatus::Sending => "sending",
        JobStatus::Sent => "sent",
        JobStatus::Failed => "failed",
    }
}

fn parse_status(value: &str) -> Option<JobStatus> {
    match value.trim().to_ascii_lowercase().as_str() {
        "pending" => Some(JobStatus::Pending),
        "sending" => Some(JobStatus::Sending),
        "sent" => Some(JobStatus::Sent),
        "failed" => Some(JobStatus::Failed),
        _ => None,
    }
}

/// The opaque keyset cursor of the queue list: the last row's creation time
/// and id, newest first.
fn encode_cursor(created_at: DateTime<Utc>, id: Uuid) -> String {
    URL_SAFE_NO_PAD.encode(format!("{}.{id}", created_at.timestamp_micros()))
}

fn decode_cursor(value: &str) -> Option<(DateTime<Utc>, Uuid)> {
    let bytes = URL_SAFE_NO_PAD.decode(value).ok()?;
    let text = String::from_utf8(bytes).ok()?;
    let (micros, id) = text.split_once('.')?;
    let created_at = DateTime::from_timestamp_micros(micros.parse().ok()?)?;
    Some((created_at, Uuid::parse_str(id).ok()?))
}

#[derive(Debug, Deserialize, IntoParams)]
pub struct QueueQuery {
    /// pending, sending, sent or failed; every status when absent.
    pub status: Option<String>,
    /// Matches the envelope sender (case-insensitive substring).
    pub q: Option<String>,
    /// Page size, at most 200 (default 50).
    pub limit: Option<u64>,
    /// The next_cursor of the previous page.
    pub cursor: Option<String>,
}

/// The outbound queue, newest first and keyset-paged.
#[utoipa::path(
    get,
    path = "/api/queue",
    tag = "operator",
    params(QueueQuery),
    responses(
        (status = 200, description = "Queued and finished outbound jobs", body = ListResponse<QueueJobResponse>),
        (status = 400, description = "Unknown status or malformed cursor"),
        (status = 403, description = "Not the operator")
    )
)]
pub async fn list_queue(
    State(state): State<AppState>,
    principal: Principal,
    Query(query): Query<QueueQuery>,
) -> Result<Response, ApiError> {
    principal.require(&state, "queue.read", None).await?;
    let limit = query
        .limit
        .unwrap_or(DEFAULT_QUEUE_LIMIT)
        .clamp(1, MAX_QUEUE_LIMIT);

    let mut filter = Condition::all();
    if let Some(value) = query.status.as_deref().filter(|value| !value.is_empty()) {
        let status = parse_status(value)
            .ok_or_else(|| bad_request("status must be pending, sending, sent or failed"))?;
        filter = filter.add(outbound_job::Column::Status.eq(status));
    }
    if let Some(needle) = query.q.as_deref().map(str::trim).filter(|q| !q.is_empty()) {
        filter = filter.add(
            Expr::col(outbound_job::Column::EnvelopeFrom)
                .ilike(format!("%{}%", escape_like(needle))),
        );
    }

    let total = outbound_job::Entity::find()
        .filter(filter.clone())
        .count(&state.db)
        .await
        .map_err(db_error)? as i64;

    let mut page = outbound_job::Entity::find().filter(filter);
    if let Some(cursor) = query.cursor.as_deref().filter(|value| !value.is_empty()) {
        let (created_at, id) =
            decode_cursor(cursor).ok_or_else(|| bad_request("Malformed cursor"))?;
        page = page.filter(
            Condition::any()
                .add(outbound_job::Column::CreatedAt.lt(created_at))
                .add(
                    Condition::all()
                        .add(outbound_job::Column::CreatedAt.eq(created_at))
                        .add(outbound_job::Column::Id.lt(id)),
                ),
        );
    }
    let mut jobs = page
        .order_by_desc(outbound_job::Column::CreatedAt)
        .order_by_desc(outbound_job::Column::Id)
        .limit(limit + 1)
        .all(&state.db)
        .await
        .map_err(db_error)?;

    let next_cursor = if jobs.len() as u64 > limit {
        jobs.truncate(limit as usize);
        jobs.last().map(|job| encode_cursor(job.created_at, job.id))
    } else {
        None
    };

    let subjects = copy_subjects(&state, &jobs).await?;
    let data = jobs
        .into_iter()
        .map(|job| {
            let subject = job
                .copy_message_id
                .and_then(|id| subjects.get(&id).cloned().flatten());
            QueueJobResponse::new(job, subject)
        })
        .collect();
    Ok(ListResponse::page(data, Some(total), limit, next_cursor).into_response())
}

/// The subjects of the sender copies a page of jobs carries, in one query.
async fn copy_subjects(
    state: &AppState,
    jobs: &[outbound_job::Model],
) -> Result<HashMap<Uuid, Option<String>>, ApiError> {
    let ids: Vec<Uuid> = jobs.iter().filter_map(|job| job.copy_message_id).collect();
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    let rows: Vec<(Uuid, Option<String>)> = message::Entity::find()
        .filter(message::Column::Id.is_in(ids))
        .select_only()
        .column(message::Column::Id)
        .column(message::Column::Subject)
        .into_tuple()
        .all(&state.db)
        .await
        .map_err(db_error)?;
    Ok(rows.into_iter().collect())
}

/// Escapes the LIKE wildcards in user input so they match literally.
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

/// Sends a failed or waiting job again now, with a fresh attempt budget. A job
/// the worker is delivering, or one already sent, is left alone (409).
#[utoipa::path(
    post,
    path = "/api/queue/{id}/retry",
    tag = "operator",
    params(("id" = Uuid, Path, description = "Outbound job id")),
    responses(
        (status = 200, description = "Queued for an immediate attempt", body = DataResponse<QueueJobResponse>),
        (status = 404, description = "Unknown job"),
        (status = 409, description = "The job is being delivered or was already sent")
    )
)]
pub async fn retry_job(
    State(state): State<AppState>,
    principal: Principal,
    ClientIp(ip): ClientIp,
    Path(id): Path<Uuid>,
) -> Result<Response, ApiError> {
    principal.require(&state, "queue.manage", None).await?;
    let now = Utc::now();
    // Conditional on the status, so a job the worker claimed between the
    // operator's read and this write is not reset under it.
    let result = outbound_job::Entity::update_many()
        .col_expr(
            outbound_job::Column::Status,
            Expr::value(JobStatus::Pending),
        )
        .col_expr(outbound_job::Column::Attempts, Expr::value(0))
        .col_expr(outbound_job::Column::NextAttemptAt, Expr::value(now))
        .col_expr(outbound_job::Column::UpdatedAt, Expr::value(now))
        .filter(outbound_job::Column::Id.eq(id))
        .filter(outbound_job::Column::Status.is_in([JobStatus::Pending, JobStatus::Failed]))
        .exec(&state.db)
        .await
        .map_err(db_error)?;
    let response = finish_transition(&state, id, result.rows_affected, "pending or failed").await?;
    if response.status().is_success() {
        access::audit(
            &state.db,
            &principal.actor(),
            ip.as_deref(),
            "queue.retry",
            &id.to_string(),
            None,
        )
        .await;
    }
    Ok(response)
}

/// Stops a waiting job: it is marked failed with the operator's reason, so the
/// sender's own copy reports that it was not delivered.
#[utoipa::path(
    post,
    path = "/api/queue/{id}/cancel",
    tag = "operator",
    params(("id" = Uuid, Path, description = "Outbound job id")),
    responses(
        (status = 200, description = "Cancelled", body = DataResponse<QueueJobResponse>),
        (status = 404, description = "Unknown job"),
        (status = 409, description = "The job is not waiting")
    )
)]
pub async fn cancel_job(
    State(state): State<AppState>,
    principal: Principal,
    ClientIp(ip): ClientIp,
    Path(id): Path<Uuid>,
) -> Result<Response, ApiError> {
    principal.require(&state, "queue.manage", None).await?;
    let result = outbound_job::Entity::update_many()
        .col_expr(outbound_job::Column::Status, Expr::value(JobStatus::Failed))
        .col_expr(
            outbound_job::Column::LastError,
            Expr::value(CANCELLED_REASON.to_string()),
        )
        .col_expr(outbound_job::Column::UpdatedAt, Expr::value(Utc::now()))
        .filter(outbound_job::Column::Id.eq(id))
        .filter(outbound_job::Column::Status.eq(JobStatus::Pending))
        .exec(&state.db)
        .await
        .map_err(db_error)?;
    let response = finish_transition(&state, id, result.rows_affected, "pending").await?;
    if response.status().is_success() {
        access::audit(
            &state.db,
            &principal.actor(),
            ip.as_deref(),
            "queue.cancel",
            &id.to_string(),
            None,
        )
        .await;
    }
    Ok(response)
}

/// Answers a queue transition: the updated job, 404 when it does not exist, or
/// 409 when it was not in a state the transition applies to.
async fn finish_transition(
    state: &AppState,
    id: Uuid,
    rows_affected: u64,
    expected: &str,
) -> Result<Response, ApiError> {
    let job = outbound_job::Entity::find_by_id(id)
        .one(&state.db)
        .await
        .map_err(db_error)?
        .ok_or_else(|| not_found("Unknown job"))?;
    if rows_affected == 0 {
        return Err(ApiError::new(
            StatusCode::CONFLICT,
            "Conflict",
            format!(
                "The job is {}; only a {expected} job can be changed",
                status_name(&job.status)
            ),
        )
        .code("conflict"));
    }
    let subjects = copy_subjects(state, std::slice::from_ref(&job)).await?;
    let subject = job
        .copy_message_id
        .and_then(|id| subjects.get(&id).cloned().flatten());
    Ok(Json(DataResponse {
        data: QueueJobResponse::new(job, subject),
    })
    .into_response())
}

// ---------------------------------------------------------------------------
// Spam engine
// ---------------------------------------------------------------------------

#[derive(Debug, Serialize, ToSchema)]
pub struct SpamEngineResponse {
    /// off, log or quarantine.
    pub mode: String,
    pub enabled: bool,
    /// Scores at or above which a message is filed as junk, discarded or refused.
    pub junk_threshold: f32,
    pub discard_threshold: f32,
    pub reject_threshold: f32,
    pub allow_reject: bool,
    pub dnsbl_zones: Vec<String>,
    pub greylist: bool,
    pub greylist_delay_secs: u64,
    pub ratelimit: bool,
    pub ratelimit_max: u32,
    /// Whether greylisting and rate limits share state through Redis.
    pub redis: bool,
    pub clamav: bool,
    pub olefy: bool,
    pub tika: bool,
    pub pyzor: bool,
    pub rules: usize,
    pub traps: usize,
    pub rules_url: bool,
    pub classifier_min_samples: u64,
}

/// The effective spam engine configuration, read-only: it comes from the
/// environment and the spam config file, not from this API.
#[utoipa::path(
    get,
    path = "/api/spam/engine",
    tag = "operator",
    responses(
        (status = 200, description = "Spam engine configuration", body = DataResponse<SpamEngineResponse>),
        (status = 403, description = "Not the operator")
    )
)]
pub async fn get_spam_engine(
    State(state): State<AppState>,
    principal: Principal,
) -> Result<Response, ApiError> {
    principal.require(&state, "spam.read", None).await?;
    // A running engine reports the configuration it was started with; with
    // filtering off there is none, so read what the next start would use.
    let config = match &state.spam {
        Some(engine) => engine.config.clone(),
        None => std::sync::Arc::new(mailcore::spam::SpamConfig::load()),
    };
    let mode = match config.mode {
        mailcore::spam::config::SpamMode::Off => "off",
        mailcore::spam::config::SpamMode::Log => "log",
        mailcore::spam::config::SpamMode::Quarantine => "quarantine",
    };
    let data = SpamEngineResponse {
        mode: mode.to_string(),
        enabled: state.spam.is_some(),
        junk_threshold: config.thresholds.spam,
        discard_threshold: config.thresholds.discard,
        reject_threshold: config.thresholds.reject,
        allow_reject: config.allow_reject,
        dnsbl_zones: config.dnsbl.iter().map(|zone| zone.zone.clone()).collect(),
        greylist: config.greylist,
        greylist_delay_secs: config.greylist_delay_secs,
        ratelimit: config.ratelimit,
        ratelimit_max: config.ratelimit_max,
        redis: config.redis_url.is_some(),
        clamav: config.scanners.clamav.is_some(),
        olefy: config.scanners.olefy.is_some(),
        tika: config.scanners.tika.is_some(),
        pyzor: config.pyzor.is_some(),
        rules: config.rules.len(),
        traps: config.traps.len(),
        rules_url: config.rules_url.is_some(),
        classifier_min_samples: config.classifier.min_samples,
    };
    Ok(Json(DataResponse { data }).into_response())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_cursor_round_trips() {
        let at = DateTime::from_timestamp_micros(1_760_000_000_123_456).unwrap();
        let id = Uuid::now_v7();
        assert_eq!(decode_cursor(&encode_cursor(at, id)), Some((at, id)));
        assert_eq!(decode_cursor("not-a-cursor"), None);
    }

    #[test]
    fn statuses_parse_by_name() {
        assert_eq!(parse_status(" Failed "), Some(JobStatus::Failed));
        assert_eq!(parse_status("bogus"), None);
        assert_eq!(status_name(&JobStatus::Sending), "sending");
    }

    #[test]
    fn like_wildcards_match_literally() {
        assert_eq!(escape_like("a%b_c\\"), "a\\%b\\_c\\\\");
    }
}
