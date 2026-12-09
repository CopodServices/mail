//! The client for the mail HTTP API. The admin service holds the mail
//! operator key and is the only thing that ever sends it; the browser never
//! sees it.

use crate::error::{ApiError, bad_gateway, bad_request};
use axum::body::{Body, Bytes};
use axum::http::{HeaderValue, Method, StatusCode, header};
use axum::response::{IntoResponse, Response};
use reqwest::Url;
use serde_json::Value;
use std::time::Duration;

#[derive(Clone)]
pub struct MailClient {
    http: reqwest::Client,
    base: Url,
    key: Option<String>,
}

/// What the mail API answered.
#[derive(Debug)]
pub struct MailResponse {
    pub status: StatusCode,
    pub body: Bytes,
}

impl MailResponse {
    pub fn is_success(&self) -> bool {
        self.status.is_success()
    }

    pub fn json(&self) -> Option<Value> {
        serde_json::from_slice(&self.body).ok()
    }
}

impl IntoResponse for MailResponse {
    /// Relays the answer as it came: the mail API's envelopes and problems are
    /// already the shapes the admin client reads.
    fn into_response(self) -> Response {
        if self.status == StatusCode::NO_CONTENT || self.body.is_empty() {
            return self.status.into_response();
        }
        let content_type = if self.status.is_success() {
            "application/json"
        } else {
            "application/problem+json"
        };
        let mut response = Response::new(Body::from(self.body));
        *response.status_mut() = self.status;
        response
            .headers_mut()
            .insert(header::CONTENT_TYPE, HeaderValue::from_static(content_type));
        response
    }
}

impl MailClient {
    pub fn new(base: &str, key: Option<String>) -> anyhow::Result<Self> {
        let mut base = Url::parse(base)
            .map_err(|err| anyhow::anyhow!("MAIL_API_URL is not a URL ({base}): {err}"))?;
        if base.cannot_be_a_base() {
            anyhow::bail!("MAIL_API_URL must be an http(s) origin: {base}");
        }
        // Segments are appended below; a trailing slash would leave an empty one.
        let trimmed = base.path().trim_end_matches('/').to_string();
        base.set_path(&trimmed);
        // reqwest is built without a bundled crypto provider; use ring, as the
        // rest of the workspace does. Installing twice is a no-op.
        let _ = rustls::crypto::ring::default_provider().install_default();
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(30))
            .connect_timeout(Duration::from_secs(5))
            .build()?;
        Ok(Self { http, base, key })
    }

    /// `{base}/api/{segments...}`, each segment percent-encoded on its own, so
    /// an address or a domain from the browser cannot reach another route. A
    /// dot segment would be dropped by the URL rules, so it is refused.
    pub fn url(&self, segments: &[&str]) -> Result<Url, ApiError> {
        if segments
            .iter()
            .any(|segment| matches!(*segment, "" | "." | ".."))
        {
            return Err(bad_request("Invalid path segment"));
        }
        let mut url = self.base.clone();
        if let Ok(mut path) = url.path_segments_mut() {
            path.pop_if_empty().push("api");
            for segment in segments {
                path.push(segment);
            }
        }
        Ok(url)
    }

    pub async fn get(
        &self,
        segments: &[&str],
        query: &[(&str, String)],
    ) -> Result<MailResponse, ApiError> {
        self.send(Method::GET, segments, query, None).await
    }

    pub async fn send(
        &self,
        method: Method,
        segments: &[&str],
        query: &[(&str, String)],
        body: Option<&Value>,
    ) -> Result<MailResponse, ApiError> {
        let mut request = self.http.request(method, self.url(segments)?);
        if !query.is_empty() {
            request = request.query(query);
        }
        if let Some(key) = &self.key {
            request = request.bearer_auth(key);
        }
        if let Some(body) = body {
            request = request.json(body);
        }
        let response = request.send().await.map_err(|err| {
            tracing::error!(error = %err, "mail API request failed");
            bad_gateway("The mail API is unreachable")
        })?;
        let status = response.status();
        let body = response.bytes().await.map_err(|err| {
            tracing::error!(error = %err, "mail API response could not be read");
            bad_gateway("The mail API answered with an unreadable response")
        })?;

        // The key is the admin service's, not the browser's: a refusal means
        // this service is misconfigured, and relaying a 401 would send the
        // signed-in admin back to the login page for nothing.
        if status == StatusCode::UNAUTHORIZED || status == StatusCode::FORBIDDEN {
            tracing::error!(%status, "the mail API refused the admin service's key");
            return Err(bad_gateway(
                "The mail API refused the admin service's key (check MAIL_API_KEY)",
            ));
        }
        Ok(MailResponse { status, body })
    }

    /// Whether the mail API answers its health check.
    pub async fn ready(&self) -> bool {
        let mut url = self.base.clone();
        if let Ok(mut path) = url.path_segments_mut() {
            path.pop_if_empty().push("healthz");
        }
        matches!(
            self.http.get(url).timeout(Duration::from_secs(3)).send().await,
            Ok(response) if response.status().is_success()
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn segments_are_encoded_one_by_one() {
        let client = MailClient::new("http://mail:8080/", None).unwrap();
        let url = |segments: &[&str]| client.url(segments).map(|url| url.to_string());
        assert_eq!(
            url(&["mailboxes", "a@b.test"]).unwrap(),
            "http://mail:8080/api/mailboxes/a@b.test"
        );
        // A crafted value stays inside its own segment.
        assert_eq!(
            url(&["domains", "../session"]).unwrap(),
            "http://mail:8080/api/domains/..%2Fsession"
        );
        assert_eq!(
            url(&["queue", "x?y#z", "retry"]).unwrap(),
            "http://mail:8080/api/queue/x%3Fy%23z/retry"
        );
        // A dot segment would vanish from the path, so it is refused.
        for segment in ["..", ".", ""] {
            assert!(url(&["domains", segment]).is_err(), "{segment:?}");
        }
    }

    #[test]
    fn a_base_path_is_kept() {
        let client = MailClient::new("https://example.test/mail", None).unwrap();
        assert_eq!(
            client.url(&["stats"]).unwrap().as_str(),
            "https://example.test/mail/api/stats"
        );
    }
}
