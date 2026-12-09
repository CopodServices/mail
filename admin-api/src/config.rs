use anyhow::{Result, bail};

/// Settings for the admin service, read from the environment (and a `.env`
/// file in development).
#[derive(Debug, Clone)]
pub struct Config {
    /// Address the HTTP API listens on.
    pub listen: String,
    /// The admin service's own PostgreSQL database: admin users and the audit
    /// log. Never the mail database.
    pub database_url: String,
    /// Base URL of the mail HTTP API, e.g. http://mail:8080.
    pub mail_api_url: String,
    /// The mail service's operator API key, sent as a bearer token. Empty only
    /// against a development mail service that runs without a key.
    pub mail_api_key: Option<String>,
    /// HS256 secret for the admin session cookie.
    pub session_secret: String,
    /// Mark the session cookies Secure (HTTPS only).
    pub cookie_secure: bool,
    /// Seeds the first admin when the admin_users table is empty.
    pub bootstrap_username: Option<String>,
    pub bootstrap_password: Option<String>,
}

/// The shortest session secret accepted: HS256 wants at least 256 bits.
pub const MIN_SECRET_LEN: usize = 32;

impl Config {
    pub fn load() -> Result<Self> {
        let session_secret = required("ADMIN_SESSION_SECRET")?;
        if session_secret.len() < MIN_SECRET_LEN {
            bail!(
                "ADMIN_SESSION_SECRET must be at least {MIN_SECRET_LEN} characters \
                 (generate one with `openssl rand -base64 48`)"
            );
        }
        Ok(Self {
            listen: optional("ADMIN_LISTEN").unwrap_or_else(|| "0.0.0.0:8090".to_string()),
            database_url: required("ADMIN_DATABASE_URL")?,
            mail_api_url: optional("MAIL_API_URL")
                .unwrap_or_else(|| "http://127.0.0.1:8080".to_string()),
            mail_api_key: optional("MAIL_API_KEY"),
            session_secret,
            cookie_secure: flag("ADMIN_COOKIE_SECURE", true),
            bootstrap_username: optional("ADMIN_USERNAME"),
            bootstrap_password: optional("ADMIN_PASSWORD"),
        })
    }
}

fn optional(name: &str) -> Option<String> {
    std::env::var(name)
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
}

fn required(name: &str) -> Result<String> {
    match optional(name) {
        Some(value) => Ok(value),
        None => bail!("missing environment variable: {name}"),
    }
}

fn flag(name: &str, default: bool) -> bool {
    match optional(name) {
        Some(value) => matches!(
            value.to_ascii_lowercase().as_str(),
            "1" | "true" | "yes" | "on"
        ),
        None => default,
    }
}
