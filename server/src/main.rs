mod access;
mod admin;
mod api;
mod bootstrap;
mod delivery;
mod imap;
mod operator;
mod pop3;
mod session;
mod smtp;
mod spam_store;
mod state;

#[cfg(test)]
mod integration_tests;

use anyhow::Context;
use mailcore::config::Config;
use mailcore::queue::Queue;
use mailcore::relay::Relay;
use mailcore::store::MailStore;
use state::AppState;
use std::sync::Arc;
use std::time::Duration;
use tokio::net::TcpListener;
use tracing::{info, warn};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

fn main() -> anyhow::Result<()> {
    // `mail hash-password` prints an argon2 hash of the password on stdin, for
    // setting a user's password by hand. It touches no database.
    if std::env::args().nth(1).as_deref() == Some("hash-password") {
        let mut password = String::new();
        std::io::stdin().read_line(&mut password)?;
        println!(
            "{}",
            mailcore::auth::hash_password(password.trim_end_matches(['\r', '\n']))?
        );
        return Ok(());
    }
    // The worker count follows the container's CPU quota, and can be raised
    // explicitly with WORKER_THREADS. A single-worker runtime serialises every
    // parse, scan and search, so the deployment must also allow more than one
    // core for this to pay off.
    let workers = std::env::var("WORKER_THREADS")
        .ok()
        .and_then(|value| value.parse::<usize>().ok())
        .filter(|value| *value > 0)
        .unwrap_or_else(|| {
            std::thread::available_parallelism()
                .map(|count| count.get())
                .unwrap_or(4)
        });
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(workers)
        .enable_all()
        .build()
        .context("failed to start the async runtime")?;
    runtime.block_on(run(workers))
}

async fn run(workers: usize) -> anyhow::Result<()> {
    let _ = dotenvy::dotenv();

    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info,sqlx=warn".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = Arc::new(Config::load());
    info!(hostname = %config.hostname, workers, "🚀 Starting the mail service");

    let db = sea_orm::Database::connect(&config.database_url)
        .await
        .context("failed to connect to PostgreSQL")?;
    info!("✅ Connected to database");

    let store = MailStore::new(&config.s3).context("failed to build the mail store")?;

    let tls = match &config.tls {
        Some(tls) => Some(mailcore::tls::server_config(&tls.cert_path, &tls.key_path)?),
        None => None,
    };

    let spam_config = Arc::new(mailcore::spam::SpamConfig::load());

    // The authentication resolver and the DNSBL lookups share one resolver;
    // SPAM_DNS_RESOLVER points both at a resolver that permits blocklists.
    let authenticator = if config.verify_auth || !spam_config.mode.is_off() {
        match mailcore::spam::build_authenticator(spam_config.dns_resolver.as_deref()) {
            Some(authenticator) => Some(Arc::new(authenticator)),
            None => {
                warn!("DNS resolver unavailable; inbound verification disabled");
                None
            }
        }
    } else {
        None
    };

    let spam = if spam_config.mode.is_off() {
        None
    } else {
        let resolver = authenticator
            .as_ref()
            .map(|authenticator| Arc::new(authenticator.resolver().clone()));
        info!(mode = ?spam_config.mode, "spam filtering enabled");
        Some(Arc::new(
            mailcore::spam::SpamEngine::new(spam_config.clone(), resolver).await,
        ))
    };

    let verifier = match &authenticator {
        Some(authenticator) if config.verify_auth && config.verify_bimi => {
            let resolver = Arc::new(authenticator.resolver().clone());
            Some(Arc::new(mailcore::bimi::Verifier::new(resolver)?))
        }
        _ => None,
    };

    let (events, _) = tokio::sync::broadcast::channel(256);
    let state = AppState {
        db,
        config: config.clone(),
        store: store.clone(),
        authenticator,
        verifier,
        spam,
        data_slots: Arc::new(tokio::sync::Semaphore::new(16)),
        tls,
        events,
    };

    bootstrap::seed(&state).await?;

    if state.spam.is_some() {
        spam_store::load(&state).await;
        spam_store::spawn(state.clone());
    }

    let queue = Arc::new(Queue {
        db: state.db.clone(),
        store: store.clone(),
        relay: Relay::new(config.relay.clone()),
        max_attempts: config.max_attempts,
        helo: config.hostname.clone(),
    });
    queue.spawn(Duration::from_secs(config.queue_interval_secs));

    let inbound = TcpListener::bind(&config.smtp_listen)
        .await
        .with_context(|| {
            format!(
                "failed to bind the inbound listener at {}",
                config.smtp_listen
            )
        })?;
    let submission = TcpListener::bind(&config.submission_listen)
        .await
        .with_context(|| {
            format!(
                "failed to bind the submission listener at {}",
                config.submission_listen
            )
        })?;
    tokio::spawn(smtp::serve(inbound, state.clone(), smtp::Mode::Inbound));
    tokio::spawn(smtp::serve(
        submission,
        state.clone(),
        smtp::Mode::Submission,
    ));

    // The readers are opt-in, so an instance that does not set them behaves
    // exactly as it did before they existed.
    if let Some(listen) = config.imap_listen.clone() {
        let listener = TcpListener::bind(&listen)
            .await
            .with_context(|| format!("failed to bind the IMAP listener at {listen}"))?;
        if config.tls.is_none() {
            warn!(listen = %listen, "IMAP is serving plaintext; configure TLS to encrypt it");
        }
        tokio::spawn(imap::serve(listener, state.clone()));
    }
    if let Some(listen) = config.pop3_listen.clone() {
        let listener = TcpListener::bind(&listen)
            .await
            .with_context(|| format!("failed to bind the POP3 listener at {listen}"))?;
        if config.tls.is_none() {
            warn!(listen = %listen, "POP3 is serving plaintext; configure TLS to encrypt it");
        }
        tokio::spawn(pop3::serve(listener, state.clone()));
    }

    let app = api::router(state);
    let address = format!("0.0.0.0:{}", config.server_port);
    let listener = TcpListener::bind(&address)
        .await
        .with_context(|| format!("failed to bind the HTTP API at {address}"))?;
    info!("🌐 HTTP API listening on {address}");

    axum::serve(listener, app).await?;
    Ok(())
}
