pub mod audit;
pub mod mail;
pub mod session;
pub mod users;

use crate::state::AppState;
use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum::routing::get;
use sea_orm::ConnectionTrait;
use tower_http::trace::TraceLayer;
use utoipa::OpenApi;
use utoipa_axum::router::OpenApiRouter;
use utoipa_scalar::{Scalar, Servable};

#[derive(OpenApi)]
#[openapi(
    tags(
        (name = "session", description = "Admin sign-in"),
        (name = "users", description = "Admin accounts"),
        (name = "audit", description = "The audit trail of admin changes"),
        (name = "mail", description = "Domains, mailboxes, statistics, the queue and the spam engine, through the mail API")
    ),
    info(
        title = "cPOD Mail Admin API",
        version = "0.1.0",
        description = "The admin panel's API. It keeps its own database of admins and audit entries, and manages mail only through the mail API with the operator key."
    )
)]
struct ApiDoc;

pub fn router(state: AppState) -> axum::Router {
    use utoipa_axum::routes;
    let (router, api) = OpenApiRouter::with_openapi(ApiDoc::openapi())
        .routes(routes!(
            session::create_session,
            session::get_session,
            session::delete_session
        ))
        .routes(routes!(users::list_users, users::create_user))
        .routes(routes!(users::update_user, users::delete_user))
        .routes(routes!(audit::list_audit))
        .routes(routes!(mail::stats))
        .routes(routes!(mail::spam))
        .routes(routes!(mail::list_domains, mail::create_domain))
        .routes(routes!(mail::update_domain, mail::delete_domain))
        .routes(routes!(mail::list_mailboxes, mail::create_mailbox))
        .routes(routes!(mail::update_mailbox, mail::delete_mailbox))
        .routes(routes!(mail::list_queue))
        .routes(routes!(mail::retry_job))
        .routes(routes!(mail::cancel_job))
        .with_state(state.clone())
        .split_for_parts();

    router
        .route("/healthz", get(|| async { "ok" }))
        .route("/readyz", get(ready).with_state(state))
        .merge(Scalar::with_url("/scalar", api.clone()))
        .route("/scalar/openapi.json", get(Json(api)))
        .layer(TraceLayer::new_for_http())
}

/// Ready when both the admin database and the mail API answer.
async fn ready(State(state): State<AppState>) -> (StatusCode, &'static str) {
    if state.db.execute_unprepared("SELECT 1").await.is_err() {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            "admin database unavailable",
        );
    }
    if !state.mail.ready().await {
        return (StatusCode::SERVICE_UNAVAILABLE, "mail API unavailable");
    }
    (StatusCode::OK, "ok")
}
