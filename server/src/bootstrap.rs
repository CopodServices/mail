use crate::access;
use crate::state::AppState;
use anyhow::Result;
use entity::role_grant;
use mailcore::repo;
use sea_orm::{ColumnTrait, EntityTrait, PaginatorTrait, QueryFilter};
use tracing::{info, warn};

/// Ensures every configured domain exists, seeds a postmaster mailbox when a
/// bootstrap password is set, and keeps the built-in master role current. No
/// user and no admin is ever created here: the first master is granted by hand.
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

    let master = access::ensure_master_role(&state.db).await?;
    let holders = role_grant::Entity::find()
        .filter(role_grant::Column::RoleId.eq(master.id))
        .count(&state.db)
        .await?;
    if holders == 0 {
        warn!("no user holds the master role yet; grant it by hand (see the README)");
    }
    Ok(())
}
