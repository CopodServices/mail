use crate::audit;
use crate::auth::{Admin, ClientIp};
use crate::db::admin_user;
use crate::error::{ApiError, DataResponse, db_error, internal, unauthorized};
use crate::session;
use crate::state::AppState;
use axum::Json;
use axum::extract::State;
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use chrono::Utc;
use sea_orm::{ActiveModelTrait, ColumnTrait, EntityTrait, QueryFilter, Set};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Debug, Deserialize, ToSchema)]
pub struct SignIn {
    pub username: String,
    pub password: String,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct SessionResponse {
    pub id: Uuid,
    pub username: String,
    /// `master` or `sub`.
    pub role: String,
    /// The domains a sub admin manages; empty for a master, who manages all.
    pub domains: Vec<String>,
}

/// Signs an admin in: the password is checked against its argon2 hash, then
/// an httpOnly session cookie and a readable CSRF cookie are set. Repeated
/// failures for a username or from an address are refused for a while (429).
#[utoipa::path(
    post,
    path = "/api/session",
    tag = "session",
    request_body = SignIn,
    responses(
        (status = 200, description = "Signed in", body = DataResponse<SessionResponse>),
        (status = 401, description = "Wrong username or password"),
        (status = 429, description = "Too many failed sign-ins")
    )
)]
pub async fn create_session(
    State(state): State<AppState>,
    ClientIp(ip): ClientIp,
    Json(body): Json<SignIn>,
) -> Result<Response, ApiError> {
    let username: String = body
        .username
        .trim()
        .to_ascii_lowercase()
        .chars()
        .take(64)
        .collect();
    let keys = [
        format!("user:{username}"),
        format!("ip:{}", ip.as_deref().unwrap_or("unknown")),
    ];
    if let Err(wait) = state.throttle.check(&keys) {
        return Err(ApiError::new(
            StatusCode::TOO_MANY_REQUESTS,
            "Too Many Requests",
            "Too many failed sign-ins; try again shortly",
        )
        .code("throttled")
        .retry_after(wait));
    }

    let user = admin_user::Entity::find()
        .filter(admin_user::Column::Username.eq(&username))
        .one(&state.db)
        .await
        .map_err(db_error)?;
    // argon2 is deliberately slow; keep it off the async workers.
    let hash = user.as_ref().map(|user| user.password_hash.clone());
    let password = body.password;
    let verified = tokio::task::spawn_blocking(move || match hash {
        Some(hash) => session::verify_password(&hash, &password),
        None => {
            session::burn_password_check(&password);
            false
        }
    })
    .await
    .map_err(internal)?;

    let user = match user {
        Some(user) if verified && user.active => user,
        _ => {
            state.throttle.fail(&keys);
            audit::record(
                &state.db,
                &username,
                ip.as_deref(),
                "session.login_failed",
                &username,
                None,
            )
            .await;
            return Err(unauthorized("Wrong username or password"));
        }
    };
    state.throttle.clear(&keys[0]);

    let mut active: admin_user::ActiveModel = user.clone().into();
    active.last_login_at = Set(Some(Utc::now()));
    active.update(&state.db).await.map_err(db_error)?;

    let token =
        session::mint(&state.config.session_secret, user.id, &user.username).map_err(internal)?;
    audit::record(
        &state.db,
        &user.username,
        ip.as_deref(),
        "session.login",
        &user.username,
        None,
    )
    .await;

    let secure = state.config.cookie_secure;
    Ok(with_cookies(
        Json(DataResponse {
            data: SessionResponse {
                id: user.id,
                username: user.username,
                role: user.role,
                domains: assigned_domains(&state, user.id).await?,
            },
        })
        .into_response(),
        [
            session::session_cookie(&token, secure),
            session::csrf_cookie(&session::csrf_token(), secure),
        ],
    ))
}

/// The signed-in admin.
#[utoipa::path(
    get,
    path = "/api/session",
    tag = "session",
    responses(
        (status = 200, description = "The signed-in admin", body = DataResponse<SessionResponse>),
        (status = 401, description = "Not signed in")
    )
)]
pub async fn get_session(admin: Admin) -> Response {
    DataResponse {
        data: SessionResponse {
            id: admin.id,
            username: admin.username,
            role: admin.role,
            domains: admin.domains,
        },
    }
    .into_response()
}

/// Signs out: clears both cookies, whether or not the session is still valid.
#[utoipa::path(
    delete,
    path = "/api/session",
    tag = "session",
    responses((status = 204, description = "Signed out"))
)]
pub async fn delete_session(
    State(state): State<AppState>,
    admin: Result<Admin, ApiError>,
) -> Response {
    if let Ok(admin) = admin {
        audit::by(&state.db, &admin, "session.logout", &admin.username, None).await;
    }
    with_cookies(
        StatusCode::NO_CONTENT.into_response(),
        [
            session::cleared_cookie(session::SESSION_COOKIE),
            session::cleared_cookie(session::CSRF_COOKIE),
        ],
    )
}

async fn assigned_domains(state: &AppState, id: Uuid) -> Result<Vec<String>, ApiError> {
    use crate::db::admin_user_domain;
    Ok(admin_user_domain::Entity::find()
        .filter(admin_user_domain::Column::AdminUserId.eq(id))
        .all(&state.db)
        .await
        .map_err(db_error)?
        .into_iter()
        .map(|row| row.domain)
        .collect())
}

fn with_cookies<const N: usize>(mut response: Response, cookies: [String; N]) -> Response {
    for cookie in cookies {
        if let Ok(value) = HeaderValue::from_str(&cookie) {
            response.headers_mut().append(header::SET_COOKIE, value);
        }
    }
    response
}
