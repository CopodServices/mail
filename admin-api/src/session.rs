//! The admin session: an httpOnly cookie holding a short-lived HS256 token, and
//! a readable double-submit CSRF cookie. The names, the secret and the audience
//! all differ from the webmail session's, so neither token opens the other.

use anyhow::{Result, anyhow};
use argon2::Argon2;
use argon2::password_hash::rand_core::OsRng;
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use chrono::{Duration, Utc};
use jsonwebtoken::{Algorithm, DecodingKey, EncodingKey, Header, Validation, decode, encode};
use serde::{Deserialize, Serialize};
use std::sync::OnceLock;
use uuid::Uuid;

pub const SESSION_COOKIE: &str = "cpod_admin_session";
pub const CSRF_COOKIE: &str = "cpod_admin_csrf";
/// The audience claim; a token without it (a webmail session, say) is refused.
pub const AUDIENCE: &str = "cpod-mail-admin";
const SESSION_TTL_HOURS: i64 = 12;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Claims {
    /// The admin user id; the only claim the service trusts, re-checked
    /// against the database on every request.
    pub sub: String,
    pub name: String,
    pub aud: String,
    pub iat: i64,
    pub exp: i64,
}

pub fn max_age_secs() -> i64 {
    SESSION_TTL_HOURS * 3600
}

pub fn mint(secret: &str, admin_id: Uuid, username: &str) -> Result<String> {
    let now = Utc::now();
    let claims = Claims {
        sub: admin_id.to_string(),
        name: username.to_string(),
        aud: AUDIENCE.to_string(),
        iat: now.timestamp(),
        exp: (now + Duration::hours(SESSION_TTL_HOURS)).timestamp(),
    };
    Ok(encode(
        &Header::new(Algorithm::HS256),
        &claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )?)
}

/// The claims of a valid, unexpired admin token.
pub fn verify(secret: &str, token: &str) -> Option<Claims> {
    let mut validation = Validation::new(Algorithm::HS256);
    validation.leeway = 30;
    validation.set_audience(&[AUDIENCE]);
    decode::<Claims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &validation,
    )
    .ok()
    .map(|data| data.claims)
}

/// A fresh double-submit CSRF token.
pub fn csrf_token() -> String {
    use base64::Engine;
    use rand::RngCore;
    let mut bytes = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes)
}

pub fn session_cookie(token: &str, secure: bool) -> String {
    cookie(SESSION_COOKIE, token, secure, true)
}

pub fn csrf_cookie(token: &str, secure: bool) -> String {
    cookie(CSRF_COOKIE, token, secure, false)
}

pub fn cleared_cookie(name: &str) -> String {
    format!("{name}=; Path=/; SameSite=Strict; Max-Age=0")
}

/// The panel is never linked to from other sites, so the cookies are Strict.
fn cookie(name: &str, value: &str, secure: bool, http_only: bool) -> String {
    let mut out = format!(
        "{name}={value}; Path=/; SameSite=Strict; Max-Age={}",
        max_age_secs()
    );
    if http_only {
        out.push_str("; HttpOnly");
    }
    if secure {
        out.push_str("; Secure");
    }
    out
}

/// Reads one cookie value out of a Cookie header.
pub fn cookie_value(header: &str, name: &str) -> Option<String> {
    header.split(';').find_map(|pair| {
        let (key, value) = pair.split_once('=')?;
        (key.trim() == name).then(|| value.trim().to_string())
    })
}

pub fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

pub fn hash_password(password: &str) -> Result<String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|hash| hash.to_string())
        .map_err(|err| anyhow!("password hashing failed: {err}"))
}

pub fn verify_password(hash: &str, password: &str) -> bool {
    match PasswordHash::new(hash) {
        Ok(parsed) => Argon2::default()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok(),
        Err(_) => false,
    }
}

/// Spends the same argon2 work as a real check when the username is unknown,
/// so the response time does not reveal which usernames exist.
pub fn burn_password_check(password: &str) {
    static DUMMY: OnceLock<String> = OnceLock::new();
    let hash = DUMMY.get_or_init(|| hash_password("timing-equaliser").unwrap_or_default());
    let _ = verify_password(hash, password);
}

#[cfg(test)]
mod tests {
    use super::*;

    const SECRET: &str = "an-admin-session-secret-of-32-bytes!";

    #[test]
    fn round_trips_a_token() {
        let id = Uuid::now_v7();
        let token = mint(SECRET, id, "root").unwrap();
        let claims = verify(SECRET, &token).expect("valid token");
        assert_eq!(claims.sub, id.to_string());
        assert_eq!(claims.name, "root");
    }

    #[test]
    fn refuses_another_key_and_a_token_without_the_audience() {
        let token = mint(SECRET, Uuid::now_v7(), "root").unwrap();
        assert!(verify("another-secret-another-secret-123", &token).is_none());

        // A webmail-style token signed with the same secret but no audience.
        #[derive(Serialize)]
        struct Mailbox {
            sub: String,
            email: String,
            iat: i64,
            exp: i64,
        }
        let now = Utc::now().timestamp();
        let foreign = encode(
            &Header::new(Algorithm::HS256),
            &Mailbox {
                sub: Uuid::now_v7().to_string(),
                email: "user@example.test".to_string(),
                iat: now,
                exp: now + 3600,
            },
            &EncodingKey::from_secret(SECRET.as_bytes()),
        )
        .unwrap();
        assert!(verify(SECRET, &foreign).is_none());
    }

    #[test]
    fn cookies_are_strict_and_only_the_session_is_http_only() {
        let session = session_cookie("tok", true);
        assert!(session.starts_with("cpod_admin_session=tok"));
        assert!(session.contains("HttpOnly"));
        assert!(session.contains("SameSite=Strict"));
        assert!(session.contains("; Secure"));
        assert!(!csrf_cookie("tok", false).contains("HttpOnly"));
        assert_eq!(
            cookie_value("a=1; cpod_admin_csrf=xyz", CSRF_COOKIE).as_deref(),
            Some("xyz")
        );
    }

    #[test]
    fn verifies_only_the_right_password() {
        let hash = hash_password("correct horse").unwrap();
        assert!(verify_password(&hash, "correct horse"));
        assert!(!verify_password(&hash, "battery staple"));
        assert!(!verify_password("not-a-hash", "correct horse"));
    }
}
