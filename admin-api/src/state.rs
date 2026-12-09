use crate::config::Config;
use crate::mail::MailClient;
use crate::throttle::LoginThrottle;
use sea_orm::DatabaseConnection;
use std::sync::Arc;

#[derive(Clone)]
pub struct AppState {
    /// The admin database (admin users, audit log).
    pub db: DatabaseConnection,
    pub config: Arc<Config>,
    /// Everything about mail goes through the mail API.
    pub mail: MailClient,
    pub throttle: Arc<LoginThrottle>,
}
