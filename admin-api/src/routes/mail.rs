//! Everything about mail goes through the mail API with the operator key: the
//! admin service owns no mail data. Answers are relayed as the mail API gives
//! them (see docs/mail-api.md for their shapes), and each successful change is
//! written to the audit log.

use crate::audit;
use crate::auth::Admin;
use crate::error::{ApiError, bad_request};
use crate::state::AppState;
use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::Method;
use axum::response::{IntoResponse, Response};
use serde::{Deserialize, Deserializer};
use serde_json::{Map, Value, json};
use std::collections::HashMap;
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

// ---------------------------------------------------------------------------
// Statistics and spam
// ---------------------------------------------------------------------------

/// Instance totals: domains, mailboxes, storage, traffic and the queue.
#[utoipa::path(
    get,
    path = "/api/stats",
    tag = "mail",
    responses((status = 200, description = "Relayed from the mail API's GET /api/stats"))
)]
pub async fn stats(State(state): State<AppState>, admin: Admin) -> Result<Response, ApiError> {
    admin.require_master()?;
    Ok(state.mail.get(&["stats"], &[]).await?.into_response())
}

/// The spam engine's effective configuration (read-only).
#[utoipa::path(
    get,
    path = "/api/spam",
    tag = "mail",
    responses((status = 200, description = "Relayed from the mail API's GET /api/spam/engine"))
)]
pub async fn spam(State(state): State<AppState>, admin: Admin) -> Result<Response, ApiError> {
    admin.require_master()?;
    Ok(state
        .mail
        .get(&["spam", "engine"], &[])
        .await?
        .into_response())
}

// ---------------------------------------------------------------------------
// Domains
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateDomain {
    pub name: String,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct UpdateDomain {
    /// A disabled domain stops sending and receiving; its data stays.
    pub active: bool,
}

/// Domains, each with the number of mailboxes it holds.
#[utoipa::path(
    get,
    path = "/api/domains",
    tag = "mail",
    responses((status = 200, description = "The mail API's domain list, with mailbox_count added"))
)]
pub async fn list_domains(
    State(state): State<AppState>,
    admin: Admin,
) -> Result<Response, ApiError> {
    let domains = state.mail.get(&["domains"], &[]).await?;
    if !domains.is_success() {
        return Ok(domains.into_response());
    }
    let mailboxes = state.mail.get(&["mailboxes"], &[]).await?;
    if !mailboxes.is_success() {
        return Ok(mailboxes.into_response());
    }
    let (Some(mut domains), Some(mailboxes)) = (domains.json(), mailboxes.json()) else {
        return Err(crate::error::bad_gateway(
            "The mail API answered with malformed JSON",
        ));
    };
    let mut counted = with_mailbox_counts(&mut domains, &mailboxes);
    if !admin.is_master() {
        retain_rows(&mut counted, |row| {
            row["name"]
                .as_str()
                .is_some_and(|name| admin.can_manage_domain(name))
        });
    }
    Ok(Json(counted).into_response())
}

/// Keeps the rows of a `{"data": [...]}` list that `keep` accepts, and fixes
/// `meta.total` to match.
fn retain_rows(list: &mut Value, keep: impl Fn(&Value) -> bool) {
    if let Some(rows) = list["data"].as_array_mut() {
        rows.retain(|row| keep(row));
        let total = rows.len();
        if let Some(meta) = list.get_mut("meta").and_then(Value::as_object_mut)
            && meta.contains_key("total")
        {
            meta.insert("total".to_string(), json!(total));
        }
    }
}

/// Adds `mailbox_count` to each domain row of a `{"data": [...]}` list.
fn with_mailbox_counts(domains: &mut Value, mailboxes: &Value) -> Value {
    let mut counts: HashMap<String, i64> = HashMap::new();
    for mailbox in mailboxes["data"].as_array().into_iter().flatten() {
        if let Some((_, domain)) = mailbox["address"].as_str().and_then(|a| a.rsplit_once('@')) {
            *counts.entry(domain.to_ascii_lowercase()).or_default() += 1;
        }
    }
    if let Some(rows) = domains["data"].as_array_mut() {
        for row in rows {
            let count = row["name"]
                .as_str()
                .and_then(|name| counts.get(&name.to_ascii_lowercase()))
                .copied()
                .unwrap_or(0);
            if let Some(object) = row.as_object_mut() {
                object.insert("mailbox_count".to_string(), json!(count));
            }
        }
    }
    domains.take()
}

#[utoipa::path(
    post,
    path = "/api/domains",
    tag = "mail",
    request_body = CreateDomain,
    responses((status = 201, description = "Relayed from the mail API"))
)]
pub async fn create_domain(
    State(state): State<AppState>,
    admin: Admin,
    Json(body): Json<CreateDomain>,
) -> Result<Response, ApiError> {
    admin.require_master()?;
    let name = body.name.trim().to_ascii_lowercase();
    let response = state
        .mail
        .send(
            Method::POST,
            &["domains"],
            &[],
            Some(&json!({ "name": name })),
        )
        .await?;
    if response.is_success() {
        audit::by(&state.db, &admin, "domain.create", &name, None).await;
    }
    Ok(response.into_response())
}

#[utoipa::path(
    patch,
    path = "/api/domains/{name}",
    tag = "mail",
    request_body = UpdateDomain,
    params(("name" = String, Path, description = "Domain name")),
    responses((status = 200, description = "Relayed from the mail API"))
)]
pub async fn update_domain(
    State(state): State<AppState>,
    admin: Admin,
    Path(name): Path<String>,
    Json(body): Json<UpdateDomain>,
) -> Result<Response, ApiError> {
    admin.require_master()?;
    let response = state
        .mail
        .send(
            Method::PATCH,
            &["domains", &name],
            &[],
            Some(&json!({ "active": body.active })),
        )
        .await?;
    if response.is_success() {
        audit::by(
            &state.db,
            &admin,
            "domain.update",
            &name,
            Some(json!({ "active": body.active })),
        )
        .await;
    }
    Ok(response.into_response())
}

/// Deletes a domain with all of its mailboxes and their mail.
#[utoipa::path(
    delete,
    path = "/api/domains/{name}",
    tag = "mail",
    params(("name" = String, Path, description = "Domain name")),
    responses((status = 204, description = "Deleted"))
)]
pub async fn delete_domain(
    State(state): State<AppState>,
    admin: Admin,
    Path(name): Path<String>,
) -> Result<Response, ApiError> {
    admin.require_master()?;
    let response = state
        .mail
        .send(Method::DELETE, &["domains", &name], &[], None)
        .await?;
    if response.is_success() {
        audit::by(&state.db, &admin, "domain.delete", &name, None).await;
    }
    Ok(response.into_response())
}

// ---------------------------------------------------------------------------
// Mailboxes
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize, IntoParams)]
pub struct MailboxQuery {
    /// Only the mailboxes of this domain.
    pub domain: Option<String>,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateMailbox {
    pub address: String,
    pub password: String,
    /// Storage limit in bytes; 0 or absent for unlimited.
    #[serde(default)]
    pub quota_bytes: Option<i64>,
}

/// The fields an admin may change on a mailbox. For the nullable ones, an
/// explicit null clears the value and an absent field leaves it alone.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpdateMailbox {
    #[serde(default)]
    pub password: Option<String>,
    #[serde(default)]
    pub quota_bytes: Option<i64>,
    #[serde(default)]
    pub active: Option<bool>,
    #[serde(default, deserialize_with = "double_option")]
    #[schema(value_type = Option<String>)]
    pub forward_to: Option<Option<String>>,
    #[serde(default, deserialize_with = "double_option")]
    #[schema(value_type = Option<String>)]
    pub display_name: Option<Option<String>>,
    #[serde(default, deserialize_with = "double_option")]
    #[schema(value_type = Option<String>)]
    pub signature: Option<Option<String>>,
}

impl UpdateMailbox {
    /// The body the mail API receives: only the fields that were sent.
    fn to_mail_body(&self) -> Map<String, Value> {
        let mut body = Map::new();
        if let Some(password) = &self.password {
            body.insert("password".into(), json!(password));
        }
        if let Some(quota) = self.quota_bytes {
            body.insert("quota_bytes".into(), json!(quota));
        }
        if let Some(active) = self.active {
            body.insert("active".into(), json!(active));
        }
        for (name, value) in [
            ("forward_to", &self.forward_to),
            ("display_name", &self.display_name),
            ("signature", &self.signature),
        ] {
            if let Some(value) = value {
                body.insert(name.into(), json!(value));
            }
        }
        body
    }

    /// The same change for the audit log, with the password redacted.
    fn audit_detail(&self) -> Value {
        let mut detail = self.to_mail_body();
        if detail.contains_key("password") {
            detail.insert("password".into(), json!("changed"));
        }
        Value::Object(detail)
    }
}

fn double_option<'de, D, T>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    Option::<T>::deserialize(deserializer).map(Some)
}

#[utoipa::path(
    get,
    path = "/api/mailboxes",
    tag = "mail",
    params(MailboxQuery),
    responses((status = 200, description = "Relayed from the mail API, with used_bytes and quota_bytes"))
)]
pub async fn list_mailboxes(
    State(state): State<AppState>,
    admin: Admin,
    Query(query): Query<MailboxQuery>,
) -> Result<Response, ApiError> {
    let mut params = Vec::new();
    if let Some(domain) = query
        .domain
        .as_deref()
        .map(str::trim)
        .filter(|d| !d.is_empty())
    {
        admin.require_domain(domain)?;
        params.push(("domain", domain.to_string()));
    }
    let response = state.mail.get(&["mailboxes"], &params).await?;
    if admin.is_master() || !response.is_success() {
        return Ok(response.into_response());
    }
    // A sub admin asked for no single domain: the mail API answered for all of
    // them, so keep only the assigned ones.
    let Some(mut list) = response.json() else {
        return Err(crate::error::bad_gateway(
            "The mail API answered with malformed JSON",
        ));
    };
    retain_rows(&mut list, |row| {
        row["address"]
            .as_str()
            .is_some_and(|address| admin.require_address(address).is_ok())
    });
    Ok(Json(list).into_response())
}

/// Creates a mailbox, then applies its quota when one is given.
#[utoipa::path(
    post,
    path = "/api/mailboxes",
    tag = "mail",
    request_body = CreateMailbox,
    responses((status = 201, description = "Relayed from the mail API"))
)]
pub async fn create_mailbox(
    State(state): State<AppState>,
    admin: Admin,
    Json(body): Json<CreateMailbox>,
) -> Result<Response, ApiError> {
    if body.quota_bytes.is_some_and(|quota| quota < 0) {
        return Err(bad_request("quota_bytes must not be negative"));
    }
    let address = body.address.trim().to_ascii_lowercase();
    admin.require_address(&address)?;
    let created = state
        .mail
        .send(
            Method::POST,
            &["mailboxes"],
            &[],
            Some(&json!({ "address": address, "password": body.password })),
        )
        .await?;
    if !created.is_success() {
        return Ok(created.into_response());
    }
    let quota = body.quota_bytes.filter(|quota| *quota > 0);
    audit::by(
        &state.db,
        &admin,
        "mailbox.create",
        &address,
        Some(json!({ "quota_bytes": quota.unwrap_or(0) })),
    )
    .await;
    let Some(quota) = quota else {
        return Ok(created.into_response());
    };
    let updated = state
        .mail
        .send(
            Method::PATCH,
            &["mailboxes", &address],
            &[],
            Some(&json!({ "quota_bytes": quota })),
        )
        .await?;
    if !updated.is_success() {
        return Ok(updated.into_response());
    }
    // Answer as a create, with the mailbox as it now stands.
    let mut response = updated.into_response();
    *response.status_mut() = created.status;
    Ok(response)
}

#[utoipa::path(
    patch,
    path = "/api/mailboxes/{address}",
    tag = "mail",
    request_body = UpdateMailbox,
    params(("address" = String, Path, description = "Mailbox address")),
    responses((status = 200, description = "Relayed from the mail API"))
)]
pub async fn update_mailbox(
    State(state): State<AppState>,
    admin: Admin,
    Path(address): Path<String>,
    Json(body): Json<UpdateMailbox>,
) -> Result<Response, ApiError> {
    admin.require_address(&address)?;
    let changes = body.to_mail_body();
    if changes.is_empty() {
        return Err(bad_request("Nothing to change"));
    }
    if body.quota_bytes.is_some_and(|quota| quota < 0) {
        return Err(bad_request("quota_bytes must not be negative"));
    }
    let response = state
        .mail
        .send(
            Method::PATCH,
            &["mailboxes", &address],
            &[],
            Some(&Value::Object(changes)),
        )
        .await?;
    if response.is_success() {
        audit::by(
            &state.db,
            &admin,
            "mailbox.update",
            &address.to_ascii_lowercase(),
            Some(body.audit_detail()),
        )
        .await;
    }
    Ok(response.into_response())
}

/// Deletes a mailbox with its mail.
#[utoipa::path(
    delete,
    path = "/api/mailboxes/{address}",
    tag = "mail",
    params(("address" = String, Path, description = "Mailbox address")),
    responses((status = 204, description = "Deleted"))
)]
pub async fn delete_mailbox(
    State(state): State<AppState>,
    admin: Admin,
    Path(address): Path<String>,
) -> Result<Response, ApiError> {
    admin.require_address(&address)?;
    let response = state
        .mail
        .send(Method::DELETE, &["mailboxes", &address], &[], None)
        .await?;
    if response.is_success() {
        audit::by(
            &state.db,
            &admin,
            "mailbox.delete",
            &address.to_ascii_lowercase(),
            None,
        )
        .await;
    }
    Ok(response.into_response())
}

// ---------------------------------------------------------------------------
// Outbound queue
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize, IntoParams)]
pub struct QueueQuery {
    /// pending, sending, sent or failed.
    pub status: Option<String>,
    /// Matches the envelope sender.
    pub q: Option<String>,
    pub limit: Option<u64>,
    pub cursor: Option<String>,
}

#[utoipa::path(
    get,
    path = "/api/queue",
    tag = "mail",
    params(QueueQuery),
    responses((status = 200, description = "Relayed from the mail API's GET /api/queue"))
)]
pub async fn list_queue(
    State(state): State<AppState>,
    admin: Admin,
    Query(query): Query<QueueQuery>,
) -> Result<Response, ApiError> {
    admin.require_master()?;
    let mut params = Vec::new();
    for (name, value) in [
        ("status", query.status),
        ("q", query.q),
        ("cursor", query.cursor),
        ("limit", query.limit.map(|limit| limit.to_string())),
    ] {
        if let Some(value) = value.filter(|value| !value.trim().is_empty()) {
            params.push((name, value));
        }
    }
    Ok(state.mail.get(&["queue"], &params).await?.into_response())
}

/// Sends a failed or waiting job again now.
#[utoipa::path(
    post,
    path = "/api/queue/{id}/retry",
    tag = "mail",
    params(("id" = Uuid, Path, description = "Outbound job id")),
    responses((status = 200, description = "Relayed from the mail API"))
)]
pub async fn retry_job(
    State(state): State<AppState>,
    admin: Admin,
    Path(id): Path<Uuid>,
) -> Result<Response, ApiError> {
    queue_action(&state, &admin, id, "retry").await
}

/// Stops a waiting job.
#[utoipa::path(
    post,
    path = "/api/queue/{id}/cancel",
    tag = "mail",
    params(("id" = Uuid, Path, description = "Outbound job id")),
    responses((status = 200, description = "Relayed from the mail API"))
)]
pub async fn cancel_job(
    State(state): State<AppState>,
    admin: Admin,
    Path(id): Path<Uuid>,
) -> Result<Response, ApiError> {
    queue_action(&state, &admin, id, "cancel").await
}

async fn queue_action(
    state: &AppState,
    admin: &Admin,
    id: Uuid,
    action: &str,
) -> Result<Response, ApiError> {
    admin.require_master()?;
    let id = id.to_string();
    let response = state
        .mail
        .send(Method::POST, &["queue", &id, action], &[], None)
        .await?;
    if response.is_success() {
        audit::by(&state.db, admin, &format!("queue.{action}"), &id, None).await;
    }
    Ok(response.into_response())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_mailboxes_per_domain() {
        let mut domains = json!({ "data": [
            { "name": "a.test", "active": true },
            { "name": "B.test", "active": true },
            { "name": "c.test", "active": false }
        ]});
        let mailboxes = json!({ "data": [
            { "address": "x@a.test" }, { "address": "y@a.test" }, { "address": "z@b.test" }
        ]});
        let out = with_mailbox_counts(&mut domains, &mailboxes);
        let counts: Vec<i64> = out["data"]
            .as_array()
            .unwrap()
            .iter()
            .map(|row| row["mailbox_count"].as_i64().unwrap())
            .collect();
        assert_eq!(counts, vec![2, 1, 0]);
    }

    #[test]
    fn an_update_sends_only_what_was_given_and_redacts_the_password() {
        let update: UpdateMailbox = serde_json::from_value(json!({
            "password": "new secret value",
            "forward_to": null,
            "active": false
        }))
        .unwrap();
        let body = update.to_mail_body();
        assert_eq!(body["password"], "new secret value");
        assert_eq!(body["forward_to"], Value::Null);
        assert!(!body.contains_key("signature"));
        let detail = update.audit_detail();
        assert_eq!(detail["password"], "changed");
        assert_eq!(detail["active"], false);

        assert!(serde_json::from_value::<UpdateMailbox>(json!({ "bogus": 1 })).is_err());
    }
}
