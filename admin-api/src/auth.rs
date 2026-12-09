//! The signed-in admin, resolved from the session cookie on every request.

use crate::db::admin_user;
use crate::error::{ApiError, db_error, forbidden, unauthorized};
use crate::session;
use crate::state::AppState;
use axum::extract::{ConnectInfo, FromRequestParts};
use axum::http::request::Parts;
use axum::http::{HeaderMap, header};
use sea_orm::EntityTrait;
use std::net::SocketAddr;
use uuid::Uuid;

/// A signed-in, active admin. Every route but sign-in and the health checks
/// takes one.
#[derive(Debug, Clone)]
pub struct Admin {
    pub id: Uuid,
    pub username: String,
    /// The client address, for the audit log.
    pub ip: Option<String>,
}

impl FromRequestParts<AppState> for Admin {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let token = request_cookie(&parts.headers, session::SESSION_COOKIE)
            .ok_or_else(|| unauthorized("Sign in to continue"))?;
        let claims = session::verify(&state.config.session_secret, &token)
            .ok_or_else(|| unauthorized("The session expired; sign in again"))?;
        let id = Uuid::parse_str(&claims.sub).map_err(|_| unauthorized("Invalid session"))?;

        // Cookie-authenticated writes carry the double-submit token.
        if !matches!(parts.method.as_str(), "GET" | "HEAD" | "OPTIONS") {
            let expected = request_cookie(&parts.headers, session::CSRF_COOKIE).unwrap_or_default();
            let provided = parts
                .headers
                .get("x-csrf-token")
                .and_then(|value| value.to_str().ok())
                .unwrap_or_default();
            if expected.is_empty()
                || !session::constant_time_eq(provided.as_bytes(), expected.as_bytes())
            {
                return Err(forbidden("Missing or invalid CSRF token").code("csrf"));
            }
        }

        // The token is only a pointer: a deleted or deactivated admin loses
        // access at once, not when the token expires.
        let user = admin_user::Entity::find_by_id(id)
            .one(&state.db)
            .await
            .map_err(db_error)?
            .filter(|user| user.active)
            .ok_or_else(|| unauthorized("The session is no longer valid; sign in again"))?;

        Ok(Admin {
            id: user.id,
            username: user.username,
            ip: client_ip(parts),
        })
    }
}

/// The client address: the X-Real-IP the admin-web proxy sets, else the peer.
/// The service is meant to sit behind that proxy, not to be published.
pub fn client_ip(parts: &Parts) -> Option<String> {
    let forwarded = parts
        .headers
        .get("x-real-ip")
        .and_then(|value| value.to_str().ok())
        .map(str::trim)
        .filter(|value| !value.is_empty() && value.len() <= 64)
        .map(str::to_string);
    forwarded.or_else(|| {
        parts
            .extensions
            .get::<ConnectInfo<SocketAddr>>()
            .map(|info| info.0.ip().to_string())
    })
}

/// The caller's address as an extractor, for the routes without a session.
pub struct ClientIp(pub Option<String>);

impl<S: Send + Sync> FromRequestParts<S> for ClientIp {
    type Rejection = std::convert::Infallible;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        Ok(ClientIp(client_ip(parts)))
    }
}

pub fn request_cookie(headers: &HeaderMap, name: &str) -> Option<String> {
    let header = headers
        .get(header::COOKIE)
        .and_then(|value| value.to_str().ok())?;
    session::cookie_value(header, name)
}
