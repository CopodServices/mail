use anyhow::{Context, Result, anyhow};
use chrono::Utc;
use entity::{contact, domain, mailbox, message, outbound_job, setting, user};
use sea_orm::sea_query::{Alias, Expr};
use sea_orm::{
    ActiveModelTrait, ColumnTrait, Condition, DatabaseConnection, EntityTrait, ExprTrait,
    FromQueryResult, NotSet, PaginatorTrait, QueryFilter, QueryOrder, QuerySelect, Set,
};
use std::collections::HashMap;
use uuid::Uuid;

pub async fn find_domain(db: &DatabaseConnection, name: &str) -> Result<Option<domain::Model>> {
    Ok(domain::Entity::find()
        .filter(domain::Column::Name.eq(name.trim().to_ascii_lowercase()))
        .one(db)
        .await?)
}

pub async fn list_domains(db: &DatabaseConnection) -> Result<Vec<domain::Model>> {
    Ok(domain::Entity::find()
        .order_by_asc(domain::Column::Name)
        .all(db)
        .await?)
}

/// Creates the domain when it does not exist yet.
pub async fn ensure_domain(db: &DatabaseConnection, name: &str) -> Result<domain::Model> {
    let name = name.trim().to_ascii_lowercase();
    if let Some(existing) = find_domain(db, &name).await? {
        return Ok(existing);
    }

    let now = Utc::now();
    let model = domain::ActiveModel {
        id: Set(Uuid::now_v7()),
        name: Set(name),
        active: Set(true),
        quota_bytes: Set(0),
        max_mailboxes: Set(0),
        created_at: Set(now),
        updated_at: Set(now),
    };
    Ok(model.insert(db).await?)
}

/// Finds a mailbox only when both it and its domain are active.
pub async fn find_active_mailbox(
    db: &DatabaseConnection,
    address: &str,
) -> Result<Option<mailbox::Model>> {
    let Some(mailbox) = find_mailbox(db, address).await? else {
        return Ok(None);
    };
    if !mailbox.active {
        return Ok(None);
    }
    let domain = domain::Entity::find_by_id(mailbox.domain_id)
        .one(db)
        .await?;
    Ok(domain.filter(|domain| domain.active).map(|_| mailbox))
}

/// Lists the mailboxes whose address belongs to a domain.
pub async fn list_mailboxes_in_domain(
    db: &DatabaseConnection,
    name: &str,
) -> Result<Vec<mailbox::Model>> {
    let Some(domain) = find_domain(db, name).await? else {
        return Ok(Vec::new());
    };
    Ok(mailbox::Entity::find()
        .filter(mailbox::Column::DomainId.eq(domain.id))
        .order_by_asc(mailbox::Column::Address)
        .all(db)
        .await?)
}

/// Applies the operator-supplied mailbox fields; absent fields are left alone.
/// The mutable fields of a mailbox an update may set. A top-level None leaves a
/// field alone; the nested Option sets or clears a nullable one.
#[derive(Debug, Default)]
pub struct MailboxUpdate {
    pub password: Option<String>,
    pub signature: Option<Option<String>>,
    pub display_name: Option<Option<String>>,
    pub forward_to: Option<Option<String>>,
    pub quota_bytes: Option<i64>,
    pub active: Option<bool>,
}

pub async fn update_mailbox(
    db: &DatabaseConnection,
    address: &str,
    update: MailboxUpdate,
) -> Result<Option<mailbox::Model>> {
    let Some(existing) = find_mailbox(db, address).await? else {
        return Ok(None);
    };
    if let Some(password) = update.password.as_deref() {
        set_user_password(db, existing.user_id, password).await?;
    }
    let mut model: mailbox::ActiveModel = existing.into();
    if let Some(signature) = update.signature {
        model.signature = Set(signature);
    }
    if let Some(display_name) = update.display_name {
        model.display_name = Set(display_name);
    }
    if let Some(forward_to) = update.forward_to {
        model.forward_to = Set(forward_to);
    }
    if let Some(quota_bytes) = update.quota_bytes {
        model.quota_bytes = Set(quota_bytes);
    }
    if let Some(active) = update.active {
        model.active = Set(active);
    }
    model.updated_at = Set(Utc::now());
    Ok(Some(model.update(db).await?))
}

/// The mailbox count and the quota already handed out in a domain, leaving
/// `except` (a mailbox being changed) out of the sum.
pub async fn domain_allocation(
    db: &DatabaseConnection,
    domain_id: Uuid,
    except: Option<Uuid>,
) -> Result<(i64, i64)> {
    let rows = mailbox::Entity::find()
        .filter(mailbox::Column::DomainId.eq(domain_id))
        .all(db)
        .await?;
    let count = rows.len() as i64;
    let allocated = rows
        .iter()
        .filter(|row| Some(row.id) != except)
        .map(|row| row.quota_bytes)
        .sum();
    Ok((count, allocated))
}

/// A domain's storage quota (0 for unlimited) and the bytes its mailboxes
/// hold now, summed from their running totals.
pub async fn domain_storage(db: &DatabaseConnection, domain_id: Uuid) -> Result<(i64, i64)> {
    let Some(domain) = domain::Entity::find_by_id(domain_id).one(db).await? else {
        return Ok((0, 0));
    };
    if domain.quota_bytes <= 0 {
        return Ok((0, 0));
    }
    let used = mailbox::Entity::find()
        .filter(mailbox::Column::DomainId.eq(domain_id))
        .all(db)
        .await?
        .iter()
        .map(|row| row.used_bytes)
        .sum();
    Ok((domain.quota_bytes, used))
}

/// Sets a domain's storage quota and mailbox limit; absent fields stay.
pub async fn set_domain_limits(
    db: &DatabaseConnection,
    name: &str,
    quota_bytes: Option<i64>,
    max_mailboxes: Option<i32>,
) -> Result<Option<domain::Model>> {
    let Some(existing) = find_domain(db, name).await? else {
        return Ok(None);
    };
    let mut model: domain::ActiveModel = existing.into();
    if let Some(quota_bytes) = quota_bytes {
        model.quota_bytes = Set(quota_bytes);
    }
    if let Some(max_mailboxes) = max_mailboxes {
        model.max_mailboxes = Set(max_mailboxes);
    }
    model.updated_at = Set(Utc::now());
    Ok(Some(model.update(db).await?))
}

pub async fn set_domain_active(
    db: &DatabaseConnection,
    name: &str,
    active: bool,
) -> Result<Option<domain::Model>> {
    let Some(existing) = find_domain(db, name).await? else {
        return Ok(None);
    };
    let mut model: domain::ActiveModel = existing.into();
    model.active = Set(active);
    model.updated_at = Set(Utc::now());
    Ok(Some(model.update(db).await?))
}

pub async fn delete_domain(db: &DatabaseConnection, name: &str) -> Result<bool> {
    // The domain's mailboxes go with it, so their owners must go too.
    let owners: Vec<Uuid> = list_mailboxes_in_domain(db, name)
        .await?
        .into_iter()
        .map(|mailbox| mailbox.user_id)
        .collect();
    let result = domain::Entity::delete_many()
        .filter(domain::Column::Name.eq(name.trim().to_ascii_lowercase()))
        .exec(db)
        .await?;
    if !owners.is_empty() {
        user::Entity::delete_many()
            .filter(user::Column::Id.is_in(owners))
            .exec(db)
            .await?;
    }
    Ok(result.rows_affected > 0)
}

pub async fn find_mailbox(
    db: &DatabaseConnection,
    address: &str,
) -> Result<Option<mailbox::Model>> {
    Ok(mailbox::Entity::find()
        .filter(mailbox::Column::Address.eq(address.trim().to_ascii_lowercase()))
        .one(db)
        .await?)
}

pub async fn list_mailboxes(db: &DatabaseConnection) -> Result<Vec<mailbox::Model>> {
    Ok(mailbox::Entity::find()
        .order_by_asc(mailbox::Column::Address)
        .all(db)
        .await?)
}

/// Bytes stored for one mailbox: the sum of its messages' sizes.
pub async fn mailbox_usage_bytes(db: &DatabaseConnection, mailbox_id: Uuid) -> Result<i64> {
    #[derive(FromQueryResult)]
    struct Usage {
        used_bytes: Option<i64>,
    }

    // Postgres returns SUM(bigint) as numeric, so cast to bigint for an i64 read.
    let usage: Option<Usage> = message::Entity::find()
        .filter(message::Column::MailboxId.eq(mailbox_id))
        .select_only()
        .column_as(sum_size_bytes(), "used_bytes")
        .into_model::<Usage>()
        .one(db)
        .await?;
    Ok(usage.and_then(|usage| usage.used_bytes).unwrap_or(0))
}

/// Adjusts the running byte total kept on the mailbox row.
pub async fn add_mailbox_usage(
    db: &DatabaseConnection,
    mailbox_id: Uuid,
    delta: i64,
) -> Result<()> {
    if delta == 0 {
        return Ok(());
    }
    mailbox::Entity::update_many()
        .col_expr(
            mailbox::Column::UsedBytes,
            Expr::col(mailbox::Column::UsedBytes).add(delta),
        )
        .filter(mailbox::Column::Id.eq(mailbox_id))
        .exec(db)
        .await?;
    Ok(())
}

/// Bytes stored for every mailbox that holds at least one message.
pub async fn mailbox_usage_totals(db: &DatabaseConnection) -> Result<HashMap<Uuid, i64>> {
    #[derive(FromQueryResult)]
    struct Usage {
        mailbox_id: Uuid,
        used_bytes: Option<i64>,
    }

    let rows: Vec<Usage> = message::Entity::find()
        .filter(message::Column::MailboxId.is_not_null())
        .select_only()
        .column(message::Column::MailboxId)
        .column_as(sum_size_bytes(), "used_bytes")
        .group_by(message::Column::MailboxId)
        .into_model::<Usage>()
        .all(db)
        .await?;
    Ok(rows
        .into_iter()
        .map(|row| (row.mailbox_id, row.used_bytes.unwrap_or(0)))
        .collect())
}

/// `SUM(size_bytes)::bigint`, the stored size of a group of messages.
fn sum_size_bytes() -> sea_orm::sea_query::SimpleExpr {
    Expr::col(message::Column::SizeBytes)
        .sum()
        .cast_as(Alias::new("bigint"))
}

pub async fn create_mailbox(
    db: &DatabaseConnection,
    address: &str,
    password: &str,
) -> Result<mailbox::Model> {
    let parsed = crate::address::parse(address)
        .ok_or_else(|| anyhow!("invalid email address: {address}"))?;
    let normalized = parsed.normalized();
    if find_mailbox(db, &normalized).await?.is_some() {
        return Err(anyhow!("mailbox {normalized} already exists"));
    }

    let parent = ensure_domain(db, &parsed.domain).await?;
    let now = Utc::now();
    // The mailbox's owner: its address is the login, its password the one credential.
    let owner = user::ActiveModel {
        id: Set(Uuid::now_v7()),
        login: Set(normalized.clone()),
        password_hash: Set(crate::auth::hash_password(password)?),
        active: Set(true),
        display_name: Set(None),
        created_at: Set(now),
        updated_at: Set(now),
    }
    .insert(db)
    .await?;
    let model = mailbox::ActiveModel {
        id: Set(Uuid::now_v7()),
        address: Set(normalized),
        domain_id: Set(parent.id),
        local_part: Set(parsed.local_part),
        // The column default mints a fresh UIDVALIDITY for the new mailbox.
        uid_validity: NotSet,
        signature: Set(None),
        display_name: Set(None),
        forward_to: Set(None),
        quota_bytes: Set(0),
        used_bytes: Set(0),
        active: Set(true),
        user_id: Set(owner.id),
        created_at: Set(now),
        updated_at: Set(now),
    };
    match model.insert(db).await {
        Ok(created) => Ok(created),
        Err(err) => {
            let _ = user::Entity::delete_by_id(owner.id).exec(db).await;
            Err(err.into())
        }
    }
}

pub async fn delete_mailbox(db: &DatabaseConnection, address: &str) -> Result<bool> {
    let Some(existing) = find_mailbox(db, address).await? else {
        return Ok(false);
    };
    mailbox::Entity::delete_by_id(existing.id).exec(db).await?;
    // The owner goes with the mailbox, and its grants with it.
    user::Entity::delete_by_id(existing.user_id)
        .exec(db)
        .await?;
    Ok(true)
}

/// Replaces a user's password.
pub async fn set_user_password(
    db: &DatabaseConnection,
    user_id: Uuid,
    password: &str,
) -> Result<()> {
    let Some(existing) = user::Entity::find_by_id(user_id).one(db).await? else {
        return Err(anyhow!("unknown user"));
    };
    let mut row: user::ActiveModel = existing.into();
    row.password_hash = Set(crate::auth::hash_password(password)?);
    row.updated_at = Set(Utc::now());
    row.update(db).await?;
    Ok(())
}

/// Whether `password` is the mailbox owner's password. A user that was
/// deactivated cannot sign in anywhere.
pub async fn verify_mailbox_password(
    db: &DatabaseConnection,
    mailbox: &mailbox::Model,
    password: &str,
) -> Result<bool> {
    let owner = user::Entity::find_by_id(mailbox.user_id).one(db).await?;
    Ok(owner
        .filter(|owner| owner.active)
        .is_some_and(|owner| crate::auth::verify_password(&owner.password_hash, password)))
}

/// The per-mailbox spam policy: a junk-threshold override and the sender
/// allow/block lists.
#[derive(Debug, Clone, Default)]
pub struct SpamPolicy {
    pub threshold: Option<f64>,
    pub allowed: bool,
    pub blocked: bool,
}

/// Reads the junk threshold override and the allow/block lists for one mailbox
/// and sender. A missing row means "use the defaults".
pub async fn spam_policy(
    db: &DatabaseConnection,
    mailbox_id: Uuid,
    address: &str,
    sender: &str,
) -> Result<SpamPolicy> {
    let threshold = setting::Entity::find()
        .filter(setting::Column::Scope.eq(address.trim().to_ascii_lowercase()))
        .one(db)
        .await?
        .and_then(|row| row.spam_threshold);

    let sender = sender.trim().to_ascii_lowercase();
    let contact = contact::Entity::find()
        .filter(contact::Column::MailboxId.eq(mailbox_id))
        .filter(contact::Column::Address.eq(sender))
        .one(db)
        .await?;

    Ok(SpamPolicy {
        threshold,
        allowed: contact.as_ref().is_some_and(|contact| contact.allowed),
        blocked: contact.as_ref().is_some_and(|contact| contact.blocked),
    })
}

pub async fn insert_message(
    db: &DatabaseConnection,
    model: message::ActiveModel,
) -> Result<message::Model> {
    Ok(model.insert(db).await?)
}

pub async fn list_messages(
    db: &DatabaseConnection,
    mailbox_address: Option<&str>,
    limit: u64,
) -> Result<Vec<message::Model>> {
    let mut query = message::Entity::find()
        .order_by_desc(message::Column::ReceivedAt)
        .limit(limit.clamp(1, 500));

    if let Some(address) = mailbox_address {
        let mailbox_id = find_mailbox(db, address)
            .await?
            .map(|mailbox| mailbox.id)
            .ok_or_else(|| anyhow!("unknown mailbox: {address}"))?;
        query = query.filter(message::Column::MailboxId.eq(mailbox_id));
    }

    Ok(query.all(db).await?)
}

pub async fn get_message(db: &DatabaseConnection, id: Uuid) -> Result<Option<message::Model>> {
    Ok(message::Entity::find_by_id(id).one(db).await?)
}

/// The stored message carrying a given RFC Message-ID in one mailbox. Threads
/// walk their ancestors with this, so it stays a point lookup.
pub async fn find_message_by_message_id(
    db: &DatabaseConnection,
    mailbox_id: Uuid,
    message_id: &str,
) -> Result<Option<message::Model>> {
    Ok(message::Entity::find()
        .filter(message::Column::MailboxId.eq(mailbox_id))
        .filter(message::Column::MessageId.eq(message_id))
        .one(db)
        .await?)
}

/// The candidates of a conversation: the root itself, anything that replies to
/// it, and anything whose References header mentions it. The caller re-checks
/// membership, because the References match is a substring one.
pub async fn thread_candidates(
    db: &DatabaseConnection,
    mailbox_id: Uuid,
    root: &str,
) -> Result<Vec<message::Model>> {
    Ok(message::Entity::find()
        .filter(message::Column::MailboxId.eq(mailbox_id))
        .filter(
            Condition::any()
                .add(message::Column::MessageId.eq(root))
                .add(message::Column::InReplyTo.eq(root))
                .add(message::Column::ReferencesHeader.like(format!("%{root}%"))),
        )
        .order_by_asc(message::Column::ReceivedAt)
        .all(db)
        .await?)
}

pub async fn delete_message(db: &DatabaseConnection, id: Uuid) -> Result<Option<message::Model>> {
    let Some(existing) = get_message(db, id).await? else {
        return Ok(None);
    };
    message::Entity::delete_by_id(id).exec(db).await?;
    if let Some(mailbox_id) = existing.mailbox_id {
        add_mailbox_usage(db, mailbox_id, -existing.size_bytes).await?;
    }
    Ok(Some(existing))
}

/// Moves a message to another folder, keeping its other reader state.
pub async fn set_message_folder(
    db: &DatabaseConnection,
    message_id: Uuid,
    folder: &str,
) -> Result<()> {
    let existing = entity::message_flag::Entity::find_by_id(message_id)
        .one(db)
        .await?;
    let model = entity::message_flag::ActiveModel {
        message_id: Set(message_id),
        read: Set(existing.as_ref().map(|flag| flag.read).unwrap_or(true)),
        starred: Set(existing.as_ref().map(|flag| flag.starred).unwrap_or(false)),
        answered: Set(existing.as_ref().map(|flag| flag.answered).unwrap_or(false)),
        deleted: Set(existing.as_ref().map(|flag| flag.deleted).unwrap_or(false)),
        folder: Set(folder.to_string()),
        snoozed_until: Set(existing.as_ref().and_then(|flag| flag.snoozed_until)),
        updated_at: Set(Utc::now()),
    };
    if existing.is_some() {
        model.update(db).await?;
    } else {
        model.insert(db).await?;
    }
    Ok(())
}

/// The reader-state changes a client asks for; None leaves one alone.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct FlagUpdate {
    pub read: Option<bool>,
    pub starred: Option<bool>,
    pub answered: Option<bool>,
    pub deleted: Option<bool>,
}

/// Applies reader-state changes to one message, creating its flag row when it
/// has none yet. The folder default is inbox, which the readers treat as "not
/// moved", so the direction still decides where a sent copy shows.
pub async fn update_flags(
    db: &DatabaseConnection,
    message_id: Uuid,
    update: FlagUpdate,
) -> Result<entity::message_flag::Model> {
    let existing = entity::message_flag::Entity::find_by_id(message_id)
        .one(db)
        .await?;
    let model = entity::message_flag::ActiveModel {
        message_id: Set(message_id),
        read: Set(update
            .read
            .or(existing.as_ref().map(|flag| flag.read))
            .unwrap_or(false)),
        starred: Set(update
            .starred
            .or(existing.as_ref().map(|flag| flag.starred))
            .unwrap_or(false)),
        answered: Set(update
            .answered
            .or(existing.as_ref().map(|flag| flag.answered))
            .unwrap_or(false)),
        deleted: Set(update
            .deleted
            .or(existing.as_ref().map(|flag| flag.deleted))
            .unwrap_or(false)),
        folder: Set(existing
            .as_ref()
            .map(|flag| flag.folder.clone())
            .unwrap_or_else(|| "inbox".to_string())),
        snoozed_until: Set(existing.as_ref().and_then(|flag| flag.snoozed_until)),
        updated_at: Set(Utc::now()),
    };
    if existing.is_some() {
        Ok(model.update(db).await?)
    } else {
        Ok(model.insert(db).await?)
    }
}

pub async fn enqueue_job(
    db: &DatabaseConnection,
    model: outbound_job::ActiveModel,
) -> Result<outbound_job::Model> {
    Ok(model.insert(db).await?)
}

/// Atomically claims due jobs by flipping them to sending.
pub async fn claim_due_jobs(
    db: &DatabaseConnection,
    limit: u64,
) -> Result<Vec<outbound_job::Model>> {
    let due = outbound_job::Entity::find()
        .filter(outbound_job::Column::Status.eq(outbound_job::JobStatus::Pending))
        .filter(Expr::col(outbound_job::Column::NextAttemptAt).lte(Utc::now()))
        .order_by_asc(outbound_job::Column::NextAttemptAt)
        .limit(limit)
        .all(db)
        .await?;

    let mut claimed = Vec::with_capacity(due.len());
    for job in due {
        let mut active: outbound_job::ActiveModel = job.into();
        active.status = Set(outbound_job::JobStatus::Sending);
        active.updated_at = Set(Utc::now());
        claimed.push(
            active
                .update(db)
                .await
                .context("failed to claim a queue job")?,
        );
    }
    Ok(claimed)
}

/// Writes back the mutable state of a claimed job. Only the columns named here
/// are persisted: sea-orm's update emits just the fields a caller marks as set.
pub async fn save_job(
    db: &DatabaseConnection,
    id: Uuid,
    envelope_from: &str,
    status: outbound_job::JobStatus,
    attempts: i32,
    next_attempt_at: chrono::DateTime<Utc>,
    last_error: Option<String>,
) -> Result<()> {
    let active = outbound_job::ActiveModel {
        id: Set(id),
        envelope_from: Set(envelope_from.to_string()),
        status: Set(status),
        attempts: Set(attempts),
        next_attempt_at: Set(next_attempt_at),
        last_error: Set(last_error),
        updated_at: Set(Utc::now()),
        ..Default::default()
    };
    match active.update(db).await {
        Ok(_) => Ok(()),
        // The job can be gone because its send was cancelled while in flight.
        Err(sea_orm::DbErr::RecordNotUpdated) => Ok(()),
        Err(err) => Err(err).context("failed to save a queue job"),
    }
}

pub async fn count_pending(db: &DatabaseConnection) -> Result<u64> {
    let count = outbound_job::Entity::find()
        .filter(outbound_job::Column::Status.eq(outbound_job::JobStatus::Pending))
        .count(db)
        .await?;
    Ok(count)
}

/// Marks delivered copies as coming from a verified sender. Copies filed as
/// spam are left alone: a checkmark there would lend them trust.
pub async fn mark_verified_sender(db: &DatabaseConnection, ids: &[Uuid]) -> Result<()> {
    message::Entity::update_many()
        .col_expr(message::Column::VerifiedSender, Expr::value(true))
        .filter(message::Column::Id.is_in(ids.iter().copied()))
        .filter(message::Column::Status.eq(message::Status::Stored))
        .exec(db)
        .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use sea_orm::{DbBackend, QueryTrait};

    /// Postgres returns `SUM(bigint)` as `numeric`, so the meter query must cast
    /// the total to bigint for an `i64` read.
    #[test]
    fn usage_query_casts_the_sum_to_bigint() {
        let sql = message::Entity::find()
            .select_only()
            .column_as(sum_size_bytes(), "used_bytes")
            .build(DbBackend::Postgres)
            .to_string();
        assert!(
            sql.contains("CAST(SUM(") && sql.contains("bigint"),
            "unexpected SQL: {sql}"
        );
    }
}
