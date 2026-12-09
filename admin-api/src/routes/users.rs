//! Admin accounts. Only a master admin manages them (a sub admin may change
//! their own password). Nobody can remove, deactivate or demote their own
//! account, and the last active master always stays, so the panel can never
//! lock itself out.

use crate::audit;
use crate::auth::{Admin, ROLE_MASTER, ROLE_SUB};
use crate::db::{admin_user, admin_user_domain};
use crate::error::{
    ApiError, DataResponse, ListResponse, bad_request, conflict, db_error, forbidden, internal,
    not_found,
};
use crate::session;
use crate::state::AppState;
use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use chrono::{DateTime, Utc};
use sea_orm::{
    ActiveModelTrait, ColumnTrait, ConnectionTrait, EntityTrait, QueryFilter, QueryOrder,
    QuerySelect, Set, TransactionTrait,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use utoipa::ToSchema;
use uuid::Uuid;

pub const MIN_PASSWORD_LEN: usize = 10;
const MAX_PASSWORD_LEN: usize = 256;

#[derive(Debug, Serialize, ToSchema)]
pub struct UserResponse {
    pub id: Uuid,
    pub username: String,
    pub active: bool,
    /// `master` or `sub`.
    pub role: String,
    /// The domains a sub admin manages; empty for a master.
    pub domains: Vec<String>,
    pub last_login_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl UserResponse {
    fn new(model: admin_user::Model, mut domains: Vec<String>) -> Self {
        domains.sort();
        Self {
            id: model.id,
            username: model.username,
            active: model.active,
            role: model.role,
            domains,
            last_login_at: model.last_login_at,
            created_at: model.created_at,
            updated_at: model.updated_at,
        }
    }
}

async fn domains_of(db: &impl ConnectionTrait, id: Uuid) -> Result<Vec<String>, ApiError> {
    Ok(admin_user_domain::Entity::find()
        .filter(admin_user_domain::Column::AdminUserId.eq(id))
        .all(db)
        .await
        .map_err(db_error)?
        .into_iter()
        .map(|row| row.domain)
        .collect())
}

/// Lowercases and checks a role name.
pub fn check_role(value: &str) -> Result<&'static str, String> {
    match value.trim().to_ascii_lowercase().as_str() {
        ROLE_MASTER => Ok(ROLE_MASTER),
        ROLE_SUB => Ok(ROLE_SUB),
        _ => Err("role must be \"master\" or \"sub\"".to_string()),
    }
}

/// Lowercases, checks and de-duplicates a list of domain names.
pub fn normalize_domains(values: &[String]) -> Result<Vec<String>, String> {
    let mut out: Vec<String> = Vec::new();
    for value in values {
        let domain = value.trim().trim_end_matches('.').to_ascii_lowercase();
        let valid = !domain.is_empty()
            && domain.len() <= 253
            && domain.contains('.')
            && domain
                .chars()
                .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-'))
            && !domain.starts_with(['.', '-'])
            && !domain.contains("..");
        if !valid {
            return Err(format!("\"{}\" is not a valid domain name", value.trim()));
        }
        if !out.contains(&domain) {
            out.push(domain);
        }
    }
    Ok(out)
}

/// Replaces an admin's assigned domains.
async fn set_domains(
    db: &impl ConnectionTrait,
    id: Uuid,
    domains: &[String],
) -> Result<(), ApiError> {
    admin_user_domain::Entity::delete_many()
        .filter(admin_user_domain::Column::AdminUserId.eq(id))
        .exec(db)
        .await
        .map_err(db_error)?;
    for domain in domains {
        admin_user_domain::ActiveModel {
            admin_user_id: Set(id),
            domain: Set(domain.clone()),
        }
        .insert(db)
        .await
        .map_err(db_error)?;
    }
    Ok(())
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateUser {
    pub username: String,
    pub password: String,
    /// `master` or `sub`; defaults to `sub`, the safer one.
    #[serde(default)]
    pub role: Option<String>,
    /// The domains a sub admin manages. Ignored for a master.
    #[serde(default)]
    pub domains: Vec<String>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpdateUser {
    /// A new password; changing your own also needs `current_password`.
    #[serde(default)]
    pub password: Option<String>,
    #[serde(default)]
    pub current_password: Option<String>,
    #[serde(default)]
    pub active: Option<bool>,
    #[serde(default)]
    pub role: Option<String>,
    /// Replaces the assigned domains (sub admins only).
    #[serde(default)]
    pub domains: Option<Vec<String>>,
}

/// Lowercases a username and checks it: 3 to 64 characters of a-z, 0-9, dot,
/// dash and underscore, starting with a letter or digit.
pub fn normalize_username(value: &str) -> Result<String, String> {
    let username = value.trim().to_ascii_lowercase();
    let valid_chars = username
        .chars()
        .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_'));
    let starts_well = username
        .chars()
        .next()
        .is_some_and(|ch| ch.is_ascii_alphanumeric());
    if !(3..=64).contains(&username.len()) || !valid_chars || !starts_well {
        return Err(
            "username must be 3-64 characters of a-z, 0-9, '.', '-' or '_', starting with a letter or digit"
                .to_string(),
        );
    }
    Ok(username)
}

pub fn check_password(password: &str) -> Result<(), String> {
    let length = password.chars().count();
    if length < MIN_PASSWORD_LEN {
        return Err(format!(
            "password must be at least {MIN_PASSWORD_LEN} characters"
        ));
    }
    if length > MAX_PASSWORD_LEN {
        return Err(format!(
            "password must be at most {MAX_PASSWORD_LEN} characters"
        ));
    }
    Ok(())
}

async fn hash(password: String) -> Result<String, ApiError> {
    tokio::task::spawn_blocking(move || session::hash_password(&password))
        .await
        .map_err(internal)?
        .map_err(internal)
}

#[utoipa::path(
    get,
    path = "/api/users",
    tag = "users",
    responses((status = 200, description = "Admin accounts", body = ListResponse<UserResponse>))
)]
pub async fn list_users(State(state): State<AppState>, admin: Admin) -> Result<Response, ApiError> {
    admin.require_master()?;
    let users = admin_user::Entity::find()
        .order_by_asc(admin_user::Column::Username)
        .all(&state.db)
        .await
        .map_err(db_error)?;
    let mut by_user: HashMap<Uuid, Vec<String>> = HashMap::new();
    for row in admin_user_domain::Entity::find()
        .all(&state.db)
        .await
        .map_err(db_error)?
    {
        by_user
            .entry(row.admin_user_id)
            .or_default()
            .push(row.domain);
    }
    Ok(ListResponse::new(
        users
            .into_iter()
            .map(|user| {
                let domains = by_user.remove(&user.id).unwrap_or_default();
                UserResponse::new(user, domains)
            })
            .collect(),
    )
    .into_response())
}

#[utoipa::path(
    post,
    path = "/api/users",
    tag = "users",
    request_body = CreateUser,
    responses(
        (status = 201, description = "Admin created", body = DataResponse<UserResponse>),
        (status = 400, description = "Invalid username or password"),
        (status = 409, description = "The username is taken")
    )
)]
pub async fn create_user(
    State(state): State<AppState>,
    admin: Admin,
    Json(body): Json<CreateUser>,
) -> Result<Response, ApiError> {
    admin.require_master()?;
    let username = normalize_username(&body.username).map_err(bad_request)?;
    check_password(&body.password).map_err(bad_request)?;
    let role = check_role(body.role.as_deref().unwrap_or(ROLE_SUB)).map_err(bad_request)?;
    let domains = if role == ROLE_SUB {
        normalize_domains(&body.domains).map_err(bad_request)?
    } else {
        Vec::new()
    };
    let exists = admin_user::Entity::find()
        .filter(admin_user::Column::Username.eq(&username))
        .one(&state.db)
        .await
        .map_err(db_error)?
        .is_some();
    if exists {
        return Err(conflict("An admin with that username already exists"));
    }

    let now = Utc::now();
    let user = admin_user::ActiveModel {
        id: Set(Uuid::now_v7()),
        username: Set(username.clone()),
        password_hash: Set(hash(body.password).await?),
        active: Set(true),
        role: Set(role.to_string()),
        last_login_at: Set(None),
        created_at: Set(now),
        updated_at: Set(now),
    }
    .insert(&state.db)
    .await
    .map_err(|err| {
        // Two creates racing for one name: the unique index decides.
        if err.to_string().contains("duplicate key") {
            conflict("An admin with that username already exists")
        } else {
            db_error(err)
        }
    })?;
    set_domains(&state.db, user.id, &domains).await?;
    audit::by(
        &state.db,
        &admin,
        "user.create",
        &username,
        Some(json!({ "role": role, "domains": domains })),
    )
    .await;
    Ok((
        StatusCode::CREATED,
        Json(DataResponse {
            data: UserResponse::new(user, domains),
        }),
    )
        .into_response())
}

#[utoipa::path(
    patch,
    path = "/api/users/{id}",
    tag = "users",
    request_body = UpdateUser,
    params(("id" = Uuid, Path, description = "Admin id")),
    responses(
        (status = 200, description = "Admin updated", body = DataResponse<UserResponse>),
        (status = 403, description = "Wrong current password"),
        (status = 404, description = "Unknown admin"),
        (status = 409, description = "Would deactivate yourself or the last active admin")
    )
)]
pub async fn update_user(
    State(state): State<AppState>,
    admin: Admin,
    Path(id): Path<Uuid>,
    Json(body): Json<UpdateUser>,
) -> Result<Response, ApiError> {
    if body.password.is_none()
        && body.active.is_none()
        && body.role.is_none()
        && body.domains.is_none()
    {
        return Err(bad_request(
            "Nothing to change: send password, active, role or domains",
        ));
    }
    // A sub admin may only change their own password.
    if !admin.is_master()
        && (id != admin.id
            || body.password.is_none()
            || body.active.is_some()
            || body.role.is_some()
            || body.domains.is_some())
    {
        admin.require_master()?;
    }
    if body.active == Some(false) && id == admin.id {
        return Err(conflict("You cannot deactivate your own account"));
    }
    let role = match body.role.as_deref() {
        Some(value) => Some(check_role(value).map_err(bad_request)?),
        None => None,
    };
    if role == Some(ROLE_SUB) && id == admin.id {
        return Err(conflict("You cannot demote your own account"));
    }
    let domains = match body.domains.as_deref() {
        Some(values) => Some(normalize_domains(values).map_err(bad_request)?),
        None => None,
    };
    let password_hash = match body.password.as_deref() {
        Some(password) => {
            check_password(password).map_err(bad_request)?;
            Some(hash(password.to_string()).await?)
        }
        None => None,
    };

    let txn = state.db.begin().await.map_err(db_error)?;
    // Lock the active masters, so two masters deactivating or demoting each
    // other at once cannot both succeed and leave nobody.
    let active_masters = admin_user::Entity::find()
        .filter(admin_user::Column::Active.eq(true))
        .filter(admin_user::Column::Role.eq(ROLE_MASTER))
        .lock_exclusive()
        .all(&txn)
        .await
        .map_err(db_error)?
        .len();
    let user = admin_user::Entity::find_by_id(id)
        .one(&txn)
        .await
        .map_err(db_error)?
        .ok_or_else(|| not_found("Unknown admin"))?;

    let is_active_master = user.active && user.role == ROLE_MASTER;
    if is_active_master
        && (body.active == Some(false) || role == Some(ROLE_SUB))
        && active_masters <= 1
    {
        return Err(conflict("The last active master admin cannot be removed"));
    }
    if password_hash.is_some() && id == admin.id {
        let current = body.current_password.clone().unwrap_or_default();
        let stored = user.password_hash.clone();
        let matches =
            tokio::task::spawn_blocking(move || session::verify_password(&stored, &current))
                .await
                .map_err(internal)?;
        if !matches {
            return Err(forbidden("The current password is wrong").code("wrong_password"));
        }
    }

    let final_role = role.unwrap_or(if user.role == ROLE_MASTER {
        ROLE_MASTER
    } else {
        ROLE_SUB
    });
    let mut model: admin_user::ActiveModel = user.into();
    if let Some(hash) = password_hash.clone() {
        model.password_hash = Set(hash);
    }
    if let Some(active) = body.active {
        model.active = Set(active);
    }
    model.role = Set(final_role.to_string());
    model.updated_at = Set(Utc::now());
    let updated = model.update(&txn).await.map_err(db_error)?;
    // A master manages everything, so it keeps no assignments.
    if final_role == ROLE_MASTER {
        set_domains(&txn, id, &[]).await?;
    } else if let Some(domains) = &domains {
        set_domains(&txn, id, domains).await?;
    }
    let current_domains = domains_of(&txn, id).await?;
    txn.commit().await.map_err(db_error)?;

    audit::by(
        &state.db,
        &admin,
        "user.update",
        &updated.username,
        Some(json!({
            "password_changed": password_hash.is_some(),
            "active": body.active,
            "role": role,
            "domains": domains,
        })),
    )
    .await;
    Ok(DataResponse {
        data: UserResponse::new(updated, current_domains),
    }
    .into_response())
}

#[utoipa::path(
    delete,
    path = "/api/users/{id}",
    tag = "users",
    params(("id" = Uuid, Path, description = "Admin id")),
    responses(
        (status = 204, description = "Deleted"),
        (status = 404, description = "Unknown admin"),
        (status = 409, description = "Would delete yourself or the last active admin")
    )
)]
pub async fn delete_user(
    State(state): State<AppState>,
    admin: Admin,
    Path(id): Path<Uuid>,
) -> Result<Response, ApiError> {
    admin.require_master()?;
    if id == admin.id {
        return Err(conflict("You cannot delete your own account"));
    }
    let txn = state.db.begin().await.map_err(db_error)?;
    let active_count = admin_user::Entity::find()
        .filter(admin_user::Column::Active.eq(true))
        .filter(admin_user::Column::Role.eq(ROLE_MASTER))
        .lock_exclusive()
        .all(&txn)
        .await
        .map_err(db_error)?
        .len();
    let user = admin_user::Entity::find_by_id(id)
        .one(&txn)
        .await
        .map_err(db_error)?
        .ok_or_else(|| not_found("Unknown admin"))?;
    if user.active && user.role == ROLE_MASTER && active_count <= 1 {
        return Err(conflict("The last active master admin cannot be deleted"));
    }
    admin_user::Entity::delete_by_id(id)
        .exec(&txn)
        .await
        .map_err(db_error)?;
    txn.commit().await.map_err(db_error)?;

    audit::by(&state.db, &admin, "user.delete", &user.username, None).await;
    Ok(StatusCode::NO_CONTENT.into_response())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn usernames_are_lowercased_and_checked() {
        assert_eq!(normalize_username(" Root.Admin ").unwrap(), "root.admin");
        for bad in ["ab", "-root", "root admin", "röot", &"a".repeat(65)] {
            assert!(normalize_username(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn passwords_need_a_minimum_length() {
        assert!(check_password("short").is_err());
        assert!(check_password("long enough!").is_ok());
        assert!(check_password(&"x".repeat(MAX_PASSWORD_LEN + 1)).is_err());
    }
}
