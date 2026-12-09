//! cPOD Mail admin service: the API behind the admin panel (admin-web).
//!
//! It keeps its own PostgreSQL database (admin accounts and the audit log) and
//! manages mail only through the mail HTTP API, with the operator key that it
//! alone holds.

mod audit;
mod auth;
mod bootstrap;
mod config;
mod db;
mod error;
mod mail;
mod migration;
mod routes;
mod session;
mod state;
mod throttle;

#[cfg(test)]
mod tests;

use anyhow::Context;
use config::Config;
use mail::MailClient;
use sea_orm_migration::MigratorTrait;
use state::AppState;
use std::net::SocketAddr;
use std::sync::Arc;
use throttle::LoginThrottle;
use tokio::net::TcpListener;
use tracing::{info, warn};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let _ = dotenvy::dotenv();
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info,sqlx=warn,tower_http=info".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();
    let config = Arc::new(Config::load()?);
    let db = sea_orm::Database::connect(&config.database_url)
        .await
        .context("failed to connect to the admin database (ADMIN_DATABASE_URL)")?;
    migration::Migrator::up(&db, None)
        .await
        .context("failed to migrate the admin database")?;
    info!("✅ Admin database ready");

    // `admin-api migrate` applies the migrations and exits.
    if std::env::args().nth(1).as_deref() == Some("migrate") {
        return Ok(());
    }

    if config.mail_api_key.is_none() {
        warn!(
            "MAIL_API_KEY is empty: only a development mail service without API_KEY accepts that"
        );
    }
    let state = AppState {
        db,
        config: config.clone(),
        mail: MailClient::new(&config.mail_api_url, config.mail_api_key.clone())?,
        throttle: Arc::new(LoginThrottle::default()),
    };
    bootstrap::seed(&state).await?;

    let listener = TcpListener::bind(&config.listen)
        .await
        .with_context(|| format!("failed to bind {}", config.listen))?;
    info!(listen = %config.listen, mail_api = %config.mail_api_url, "🚀 Admin API listening");
    axum::serve(
        listener,
        routes::router(state).into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown())
    .await?;
    Ok(())
}

async fn shutdown() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut signal) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            signal.recv().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
    info!("shutting down");
}
