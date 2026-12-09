//! Admin accounts. Nobody can remove or deactivate their own account, and the
//! last active admin always stays, so the panel can never lock itself out.

use crate::audit;
use crate::auth::Admin;
use crate::db::admin_user;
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
    ActiveModelTrait, ColumnTrait, EntityTrait, QueryFilter, QueryOrder, QuerySelect, Set,
    TransactionTrait,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use utoipa::ToSchema;
use uuid::Uuid;

pub const MIN_PASSWORD_LEN: usize = 10;
const MAX_PASSWORD_LEN: usize = 256;

#[derive(Debug, Serialize, ToSchema)]
pub struct UserResponse {
    pub id: Uuid,
    pub username: String,
    pub active: bool,
    pub last_login_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl From<admin_user::Model> for UserResponse {
    fn from(model: admin_user::Model) -> Self {
        Self {
            id: model.id,
            username: model.username,
            active: model.active,
            last_login_at: model.last_login_at,
            created_at: model.created_at,
            updated_at: model.updated_at,
        }
    }
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateUser {
    pub username: String,
    pub password: String,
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
pub async fn list_users(
    State(state): State<AppState>,
    _admin: Admin,
) -> Result<Response, ApiError> {
    let users = admin_user::Entity::find()
        .order_by_asc(admin_user::Column::Username)
        .all(&state.db)
        .await
        .map_err(db_error)?;
    Ok(ListResponse::new(users.into_iter().map(UserResponse::from).collect()).into_response())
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
    let username = normalize_username(&body.username).map_err(bad_request)?;
    check_password(&body.password).map_err(bad_request)?;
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
    audit::by(&state.db, &admin, "user.create", &username, None).await;
    Ok((
        StatusCode::CREATED,
        Json(DataResponse {
            data: UserResponse::from(user),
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
    if body.password.is_none() && body.active.is_none() {
        return Err(bad_request("Nothing to change: send password or active"));
    }
    if body.active == Some(false) && id == admin.id {
        return Err(conflict("You cannot deactivate your own account"));
    }
    let password_hash = match body.password.as_deref() {
        Some(password) => {
            check_password(password).map_err(bad_request)?;
            Some(hash(password.to_string()).await?)
        }
        None => None,
    };

    let txn = state.db.begin().await.map_err(db_error)?;
    // Lock the active admins, so two admins deactivating each other at once
    // cannot both succeed and leave nobody.
    let active_ids: Vec<Uuid> = admin_user::Entity::find()
        .filter(admin_user::Column::Active.eq(true))
        .lock_exclusive()
        .all(&txn)
        .await
        .map_err(db_error)?
        .into_iter()
        .map(|user| user.id)
        .collect();
    let user = admin_user::Entity::find_by_id(id)
        .one(&txn)
        .await
        .map_err(db_error)?
        .ok_or_else(|| not_found("Unknown admin"))?;

    if body.active == Some(false) && user.active && active_ids.len() <= 1 {
        return Err(conflict("The last active admin cannot be deactivated"));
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

    let mut model: admin_user::ActiveModel = user.into();
    if let Some(hash) = password_hash.clone() {
        model.password_hash = Set(hash);
    }
    if let Some(active) = body.active {
        model.active = Set(active);
    }
    model.updated_at = Set(Utc::now());
    let updated = model.update(&txn).await.map_err(db_error)?;
    txn.commit().await.map_err(db_error)?;

    audit::by(
        &state.db,
        &admin,
        "user.update",
        &updated.username,
        Some(json!({
            "password_changed": password_hash.is_some(),
            "active": body.active,
        })),
    )
    .await;
    Ok(DataResponse {
        data: UserResponse::from(updated),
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
    if id == admin.id {
        return Err(conflict("You cannot delete your own account"));
    }
    let txn = state.db.begin().await.map_err(db_error)?;
    let active_count = admin_user::Entity::find()
        .filter(admin_user::Column::Active.eq(true))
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
    if user.active && active_count <= 1 {
        return Err(conflict("The last active admin cannot be deleted"));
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
