//! The database side of the admin permissions: loading a caller's grants into
//! an [`Access`], looking up API keys, keeping the built-in master role in step
//! with the catalogue, and writing the audit trail.

use axum::extract::FromRequestParts;
use axum::extract::connect_info::ConnectInfo;
use axum::http::request::Parts;
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use chrono::Utc;
use entity::{api_key, audit_log, mailbox, role, role_grant, user};
use mailcore::rbac::{self, Access, Grant, MASTER_ROLE};
use rand::RngCore;
use sea_orm::{
    ActiveModelTrait, ColumnTrait, ConnectionTrait, DbErr, EntityTrait, QueryFilter, Set,
};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::{BTreeSet, HashMap};
use std::net::SocketAddr;
use uuid::Uuid;

/// Every API key starts with this, so one is told from a session token at a glance.
pub const KEY_PREFIX: &str = "cpk_";

/// The permission keys stored on a role row.
pub fn role_permissions(role: &role::Model) -> BTreeSet<String> {
    strings(&role.permissions)
}

pub fn strings(value: &Value) -> BTreeSet<String> {
    value
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|item| item.as_str().map(str::to_string))
        .collect()
}

pub fn to_json(values: &BTreeSet<String>) -> Value {
    json!(values.iter().collect::<Vec<_>>())
}

fn grant_of(role: &role::Model, all_domains: bool, domains: &Value) -> Grant {
    Grant {
        permissions: role_permissions(role),
        all_domains,
        domains: strings(domains),
        master: role.system && role.name == MASTER_ROLE,
    }
}

/// Everything a user may do. A deactivated user has no access.
pub async fn load_access(db: &impl ConnectionTrait, user_id: Uuid) -> Result<Access, DbErr> {
    let active = user::Entity::find_by_id(user_id)
        .one(db)
        .await?
        .is_some_and(|user| user.active);
    if !active {
        return Ok(Access::default());
    }
    let grants = role_grant::Entity::find()
        .filter(role_grant::Column::UserId.eq(user_id))
        .all(db)
        .await?;
    if grants.is_empty() {
        return Ok(Access::default());
    }
    let roles: HashMap<Uuid, role::Model> = role::Entity::find()
        .filter(role::Column::Id.is_in(grants.iter().map(|grant| grant.role_id)))
        .all(db)
        .await?
        .into_iter()
        .map(|role| (role.id, role))
        .collect();
    Ok(Access::new(
        grants
            .iter()
            .filter_map(|grant| {
                roles
                    .get(&grant.role_id)
                    .map(|role| grant_of(role, grant.all_domains, &grant.domains))
            })
            .collect(),
    ))
}

/// The user behind a mailbox, if the mailbox has been linked to one.
pub async fn user_of_mailbox(
    db: &impl ConnectionTrait,
    mailbox_id: Uuid,
) -> Result<Option<Uuid>, DbErr> {
    Ok(mailbox::Entity::find_by_id(mailbox_id)
        .one(db)
        .await?
        .filter(|mailbox| mailbox.active)
        .map(|mailbox| mailbox.user_id))
}

/// What a signed-in mailbox may administer: nothing until it is linked to a user.
pub async fn load_mailbox_access(
    db: &impl ConnectionTrait,
    mailbox_id: Uuid,
) -> Result<Access, DbErr> {
    match user_of_mailbox(db, mailbox_id).await? {
        Some(user_id) => load_access(db, user_id).await,
        None => Ok(Access::default()),
    }
}

/// The mailbox linked to a user, if any.
pub async fn mailbox_of_user(
    db: &impl ConnectionTrait,
    user_id: Uuid,
) -> Result<Option<mailbox::Model>, DbErr> {
    mailbox::Entity::find()
        .filter(mailbox::Column::UserId.eq(user_id))
        .one(db)
        .await
}

/// The SHA-256 of a key, as hex: what is stored and looked up.
pub fn hash_key(token: &str) -> String {
    Sha256::digest(token.as_bytes())
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

/// A fresh random key and the short prefix kept to recognise it.
pub fn new_key() -> (String, String) {
    let mut bytes = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    let token = format!("{KEY_PREFIX}{}", URL_SAFE_NO_PAD.encode(bytes));
    let prefix = token.chars().take(KEY_PREFIX.len() + 6).collect();
    (token, prefix)
}

/// An API key found by its token, with the access its role and scope give it.
pub async fn load_key(
    db: &impl ConnectionTrait,
    token: &str,
) -> Result<Option<(api_key::Model, Access)>, DbErr> {
    let Some(key) = api_key::Entity::find()
        .filter(api_key::Column::KeyHash.eq(hash_key(token)))
        .filter(api_key::Column::RevokedAt.is_null())
        .one(db)
        .await?
    else {
        return Ok(None);
    };
    let Some(role) = role::Entity::find_by_id(key.role_id).one(db).await? else {
        return Ok(None);
    };
    let access = Access::new(vec![grant_of(&role, key.all_domains, &key.domains)]);
    Ok(Some((key, access)))
}

/// Notes that a key was just used, at most once a minute.
pub async fn touch_key(db: &impl ConnectionTrait, key: &api_key::Model) {
    let now = Utc::now();
    if key
        .last_used_at
        .is_some_and(|at| now.signed_duration_since(at).num_seconds() < 60)
    {
        return;
    }
    let mut row: api_key::ActiveModel = key.clone().into();
    row.last_used_at = Set(Some(now));
    if let Err(err) = row.update(db).await {
        tracing::warn!(error = %err, "could not record the API key's use");
    }
}

/// Makes sure the built-in master role exists and holds every permission the
/// catalogue has now.
pub async fn ensure_master_role(db: &impl ConnectionTrait) -> Result<role::Model, DbErr> {
    let all = to_json(&rbac::all_permissions());
    let now = Utc::now();
    if let Some(existing) = role::Entity::find()
        .filter(role::Column::Name.eq(MASTER_ROLE))
        .one(db)
        .await?
    {
        if existing.permissions == all && existing.system {
            return Ok(existing);
        }
        let mut row: role::ActiveModel = existing.into();
        row.permissions = Set(all);
        row.system = Set(true);
        row.updated_at = Set(now);
        return row.update(db).await;
    }
    role::ActiveModel {
        id: Set(Uuid::now_v7()),
        name: Set(MASTER_ROLE.to_string()),
        permissions: Set(all),
        system: Set(true),
        owner_user_id: Set(None),
        created_at: Set(now),
        updated_at: Set(now),
    }
    .insert(db)
    .await
}

/// The caller's address, for the audit trail: the proxy's X-Real-IP, else the peer.
pub struct ClientIp(pub Option<String>);

impl<S: Send + Sync> FromRequestParts<S> for ClientIp {
    type Rejection = std::convert::Infallible;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        let forwarded = parts
            .headers
            .get("x-real-ip")
            .and_then(|value| value.to_str().ok())
            .map(str::trim)
            .filter(|value| !value.is_empty() && value.len() <= 64)
            .map(str::to_string);
        Ok(ClientIp(forwarded.or_else(|| {
            parts
                .extensions
                .get::<ConnectInfo<SocketAddr>>()
                .map(|info| info.0.ip().to_string())
        })))
    }
}

/// The domain an audit target belongs to: the part after `@`, or the target
/// itself when it is a bare domain name.
pub fn domain_of_target(target: &str) -> Option<String> {
    let lower = target.trim().to_ascii_lowercase();
    let candidate = match lower.rsplit_once('@') {
        Some((_, domain)) => domain,
        None => lower.as_str(),
    };
    rbac::normalize_domains(&[candidate.to_string()])
        .ok()
        .and_then(|set| set.into_iter().next())
}

/// Writes one audit row. A failed write is logged, never surfaced: the change
/// it describes has already happened.
pub async fn audit(
    db: &impl ConnectionTrait,
    actor: &str,
    ip: Option<&str>,
    action: &str,
    target: &str,
    detail: Option<Value>,
) {
    let row = audit_log::ActiveModel {
        id: Set(Uuid::now_v7()),
        actor: Set(actor.to_string()),
        action: Set(action.to_string()),
        target: Set(target.to_string()),
        domain: Set(domain_of_target(target)),
        detail: Set(detail),
        ip: Set(ip.map(str::to_string)),
        created_at: Set(Utc::now()),
    };
    if let Err(err) = row.insert(db).await {
        tracing::error!(error = %err, action, target, "failed to write the audit log");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys_are_hashed_and_prefixed() {
        let (token, prefix) = new_key();
        assert!(token.starts_with(KEY_PREFIX));
        assert!(token.starts_with(&prefix));
        assert_eq!(hash_key(&token).len(), 64);
        assert_ne!(hash_key(&token), hash_key("other"));
    }

    #[test]
    fn a_target_names_its_domain() {
        assert_eq!(domain_of_target("Me@A.test").as_deref(), Some("a.test"));
        assert_eq!(domain_of_target("a.test").as_deref(), Some("a.test"));
        assert_eq!(domain_of_target("role:support.l1"), None);
    }
}
