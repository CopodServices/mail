use crate::db::admin_user;
use crate::session;
use crate::state::AppState;
use anyhow::Result;
use chrono::Utc;
use sea_orm::{ActiveModelTrait, EntityTrait, PaginatorTrait, Set};
use tracing::{info, warn};
use uuid::Uuid;

/// Seeds the first admin from ADMIN_USERNAME and ADMIN_PASSWORD when there is
/// none yet. Later starts never touch an existing account.
pub async fn seed(state: &AppState) -> Result<()> {
    if admin_user::Entity::find().count(&state.db).await? > 0 {
        return Ok(());
    }
    let (Some(username), Some(password)) = (
        state.config.bootstrap_username.as_deref(),
        state.config.bootstrap_password.as_deref(),
    ) else {
        warn!("no admin account exists; set ADMIN_USERNAME and ADMIN_PASSWORD to seed one");
        return Ok(());
    };
    let username = crate::routes::users::normalize_username(username)
        .map_err(|err| anyhow::anyhow!("ADMIN_USERNAME: {err}"))?;
    crate::routes::users::check_password(password)
        .map_err(|err| anyhow::anyhow!("ADMIN_PASSWORD: {err}"))?;

    let now = Utc::now();
    admin_user::ActiveModel {
        id: Set(Uuid::now_v7()),
        username: Set(username.clone()),
        password_hash: Set(session::hash_password(password)?),
        active: Set(true),
        role: Set("master".to_string()),
        last_login_at: Set(None),
        created_at: Set(now),
        updated_at: Set(now),
    }
    .insert(&state.db)
    .await?;
    info!(%username, "seeded the first admin");
    Ok(())
}
