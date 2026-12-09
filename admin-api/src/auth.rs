//! The signed-in admin, resolved from the session cookie on every request.

use crate::db::{admin_user, admin_user_domain};
use crate::error::{ApiError, db_error, forbidden, unauthorized};
use crate::session;
use crate::state::AppState;
use axum::extract::{ConnectInfo, FromRequestParts};
use axum::http::request::Parts;
use axum::http::{HeaderMap, header};
use sea_orm::{ColumnTrait, EntityTrait, QueryFilter};
use std::net::SocketAddr;
use uuid::Uuid;

pub const ROLE_MASTER: &str = "master";
pub const ROLE_SUB: &str = "sub";

/// A signed-in, active admin. Every route but sign-in and the health checks
/// takes one.
#[derive(Debug, Clone)]
pub struct Admin {
    pub id: Uuid,
    pub username: String,
    /// `master` (everything) or `sub` (only `domains`).
    pub role: String,
    /// The domains a sub admin manages, lowercased; unused for a master.
    pub domains: Vec<String>,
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

        let domains = if user.role == ROLE_MASTER {
            Vec::new()
        } else {
            admin_user_domain::Entity::find()
                .filter(admin_user_domain::Column::AdminUserId.eq(user.id))
                .all(&state.db)
                .await
                .map_err(db_error)?
                .into_iter()
                .map(|row| row.domain)
                .collect()
        };

        Ok(Admin {
            id: user.id,
            username: user.username,
            role: user.role,
            domains,
            ip: client_ip(parts),
        })
    }
}

impl Admin {
    pub fn is_master(&self) -> bool {
        self.role == ROLE_MASTER
    }

    /// Refuses anyone but a master admin.
    pub fn require_master(&self) -> Result<(), ApiError> {
        if self.is_master() {
            Ok(())
        } else {
            Err(forbidden("This needs a master admin").code("master_only"))
        }
    }

    /// Whether this admin manages `domain`: a master any, a sub admin only
    /// their assigned ones.
    pub fn can_manage_domain(&self, domain: &str) -> bool {
        self.is_master()
            || self
                .domains
                .iter()
                .any(|assigned| assigned.eq_ignore_ascii_case(domain.trim()))
    }

    /// Refuses a domain this admin does not manage.
    pub fn require_domain(&self, domain: &str) -> Result<(), ApiError> {
        if self.can_manage_domain(domain) {
            Ok(())
        } else {
            Err(forbidden("That domain is not assigned to you").code("domain_forbidden"))
        }
    }

    /// Refuses a mailbox address whose domain this admin does not manage.
    pub fn require_address(&self, address: &str) -> Result<(), ApiError> {
        match address.trim().rsplit_once('@') {
            Some((_, domain)) => self.require_domain(domain),
            None if self.is_master() => Ok(()),
            None => Err(forbidden("That mailbox is not in a domain assigned to you")
                .code("domain_forbidden")),
        }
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
