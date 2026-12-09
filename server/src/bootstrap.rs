use crate::access;
use crate::state::AppState;
use anyhow::Result;
use chrono::Utc;
use entity::{role, role_grant};
use mailcore::repo;
use sea_orm::{ActiveModelTrait, ColumnTrait, EntityTrait, PaginatorTrait, QueryFilter, Set};
use tracing::{info, warn};
use uuid::Uuid;

/// Ensures every configured domain exists, seeds a postmaster mailbox when a
/// bootstrap password is set, keeps the built-in master role current, and makes
/// `ADMIN_BOOTSTRAP_ADDRESS` the first master when there is none yet.
pub async fn seed(state: &AppState) -> Result<()> {
    for name in &state.config.bootstrap_domains {
        let domain = repo::ensure_domain(&state.db, name).await?;
        info!(domain = %domain.name, "domain ready");

        if let Some(password) = &state.config.bootstrap_password {
            let address = format!("postmaster@{}", domain.name);
            if repo::find_mailbox(&state.db, &address).await?.is_none() {
                repo::create_mailbox(&state.db, &address, password).await?;
                info!(%address, "seeded bootstrap mailbox");
            }
        }
    }
    seed_master(state).await
}

async fn seed_master(state: &AppState) -> Result<()> {
    let master: role::Model = access::ensure_master_role(&state.db).await?;
    let holders = role_grant::Entity::find()
        .filter(role_grant::Column::RoleId.eq(master.id))
        .count(&state.db)
        .await?;
    if holders > 0 {
        return Ok(());
    }
    let Some(address) = state.config.admin_bootstrap_address.as_deref() else {
        warn!("no master admin exists; set ADMIN_BOOTSTRAP_ADDRESS to make one");
        return Ok(());
    };
    let mailbox = match repo::find_mailbox(&state.db, address).await? {
        Some(mailbox) => mailbox,
        None => match &state.config.bootstrap_password {
            Some(password) => repo::create_mailbox(&state.db, address, password).await?,
            None => {
                warn!(%address, "the bootstrap admin mailbox does not exist and MAIL_BOOTSTRAP_PASSWORD is unset");
                return Ok(());
            }
        },
    };
    role_grant::ActiveModel {
        id: Set(Uuid::now_v7()),
        mailbox_id: Set(mailbox.id),
        role_id: Set(master.id),
        all_domains: Set(true),
        domains: Set(serde_json::json!([])),
        granted_by: Set(None),
        created_at: Set(Utc::now()),
    }
    .insert(&state.db)
    .await?;
    access::audit(
        &state.db,
        "system",
        None,
        "grant.create",
        &mailbox.address,
        Some(serde_json::json!({ "role": "master", "bootstrap": true })),
    )
    .await;
    info!(address = %mailbox.address, "made the first master admin");
    Ok(())
}
