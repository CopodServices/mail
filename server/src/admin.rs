//! The admin area's own API: who the caller is, the permission catalogue,
//! roles, grants, API keys and the audit trail. What it lets someone change is
//! bounded by what they hold themselves (see `mailcore::rbac`).

use crate::access::{self, ClientIp};
use crate::api::{
    ApiError, DataResponse, ListResponse, Principal, bad_request, conflict, db_error, forbidden,
    not_found,
};
use crate::state::AppState;
use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use chrono::{DateTime, Utc};
use entity::{api_key, audit_log, mailbox, role, role_grant, user};
use mailcore::rbac::{self, Access, DomainScope, MASTER_ROLE};
use sea_orm::sea_query::Expr;
use sea_orm::sea_query::extension::postgres::PgExpr;
use sea_orm::{
    ActiveModelTrait, ColumnTrait, Condition, ConnectionTrait, EntityTrait, QueryFilter,
    QueryOrder, QuerySelect, Set,
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, HashMap};
use utoipa::{IntoParams, ToSchema};
use utoipa_axum::router::OpenApiRouter;
use uuid::Uuid;

const DEFAULT_LIMIT: u64 = 50;
const MAX_LIMIT: u64 = 200;

pub fn router() -> OpenApiRouter<AppState> {
    use utoipa_axum::routes;
    OpenApiRouter::new()
        .routes(routes!(admin_session))
        .routes(routes!(list_permissions))
        .routes(routes!(list_roles, create_role))
        .routes(routes!(update_role, delete_role))
        .routes(routes!(list_grants, create_grant))
        .routes(routes!(update_grant, delete_grant))
        .routes(routes!(list_users, create_user))
        .routes(routes!(update_user, delete_user))
        .routes(routes!(list_api_keys, create_api_key))
        .routes(routes!(revoke_api_key))
        .routes(routes!(list_audit))
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

fn domains_of(value: &serde_json::Value) -> BTreeSet<String> {
    access::strings(value)
}

/// The caller holds `admins.manage` over everything a grant (or key) covers.
fn covers(access: &Access, permission: &str, all: bool, domains: &BTreeSet<String>) -> bool {
    if all {
        access.has_global(permission)
    } else {
        !domains.is_empty() && domains.iter().all(|domain| access.has(permission, domain))
    }
}

/// May the caller hand out, change or take back `permissions` over this scope.
fn may_handle(
    access: &Access,
    manage: &str,
    permissions: &BTreeSet<String>,
    all: bool,
    domains: &BTreeSet<String>,
) -> bool {
    covers(access, manage, all, domains) && access.can_delegate(permissions, all, domains)
}

fn scope_of(all_domains: bool, domains: &[String]) -> Result<(bool, BTreeSet<String>), ApiError> {
    if all_domains {
        return Ok((true, BTreeSet::new()));
    }
    let set = rbac::normalize_domains(domains).map_err(bad_request)?;
    if set.is_empty() {
        return Err(bad_request(
            "Pick at least one domain, or choose all domains",
        ));
    }
    Ok((false, set))
}

fn permission_set(values: &[String]) -> Result<BTreeSet<String>, ApiError> {
    let set: BTreeSet<String> = values.iter().map(|v| v.trim().to_string()).collect();
    if let Some(unknown) = set.iter().find(|key| !rbac::is_valid(key)) {
        return Err(bad_request(format!("Unknown permission: {unknown}")));
    }
    Ok(set)
}

fn role_name(value: &str) -> Result<String, ApiError> {
    let name = value.trim();
    if name.is_empty() || name.chars().count() > 64 {
        return Err(bad_request("A role name is 1 to 64 characters"));
    }
    Ok(name.to_string())
}

/// Whether, apart from `except_user`, an active user still holds master over
/// every domain and can still sign in: through an active mailbox (outside
/// `except_domain`) or a password of its own.
pub async fn another_master_exists(
    db: &impl ConnectionTrait,
    except_user: Option<Uuid>,
    except_domain: Option<&str>,
) -> Result<bool, sea_orm::DbErr> {
    let Some(master) = role::Entity::find()
        .filter(role::Column::Name.eq(MASTER_ROLE))
        .filter(role::Column::System.eq(true))
        .one(db)
        .await?
    else {
        return Ok(false);
    };
    let grants = role_grant::Entity::find()
        .filter(role_grant::Column::RoleId.eq(master.id))
        .filter(role_grant::Column::AllDomains.eq(true))
        .all(db)
        .await?;
    for grant in grants {
        if Some(grant.user_id) == except_user {
            continue;
        }
        let Some(holder) = user::Entity::find_by_id(grant.user_id).one(db).await? else {
            continue;
        };
        if !holder.active {
            continue;
        }
        match access::mailbox_of_user(db, holder.id).await? {
            Some(mailbox) => {
                let domain = mailbox.address.rsplit_once('@').map_or("", |(_, d)| d);
                let excluded = except_domain.is_some_and(|name| name.eq_ignore_ascii_case(domain));
                if mailbox.active && !excluded {
                    return Ok(true);
                }
            }
            None => {
                return Ok(true);
            }
        }
    }
    Ok(false)
}

/// Refuses a change that would leave no master: removing or deactivating the
/// last master user (or the mailbox it signs in with).
pub async fn protect_last_master(state: &AppState, user_id: Uuid) -> Result<(), ApiError> {
    if !access::load_access(&state.db, user_id)
        .await
        .map_err(db_error)?
        .is_master()
    {
        return Ok(());
    }
    if another_master_exists(&state.db, Some(user_id), None)
        .await
        .map_err(db_error)?
    {
        return Ok(());
    }
    Err(conflict("This is the last master; make another one first"))
}

/// The same check for a mailbox: only a linked mailbox can be a master's sign-in.
pub async fn protect_last_master_mailbox(
    state: &AppState,
    mailbox: &mailbox::Model,
) -> Result<(), ApiError> {
    protect_last_master(state, mailbox.user_id).await
}

/// Refuses deleting a domain that would take the last master with it.
pub async fn protect_last_master_in_domain(state: &AppState, domain: &str) -> Result<(), ApiError> {
    let boxes = mailbox::Entity::find()
        .filter(mailbox::Column::UserId.is_not_null())
        .all(&state.db)
        .await
        .map_err(db_error)?;
    let mut masters_here = false;
    for mailbox in boxes {
        let d = mailbox.address.rsplit_once('@').map_or("", |(_, d)| d);
        if d.eq_ignore_ascii_case(domain)
            && access::load_access(&state.db, mailbox.user_id)
                .await
                .map_err(db_error)?
                .is_master()
        {
            masters_here = true;
            break;
        }
    }
    if !masters_here
        || another_master_exists(&state.db, None, Some(domain))
            .await
            .map_err(db_error)?
    {
        return Ok(());
    }
    Err(conflict(
        "This domain holds the last master; make another one first",
    ))
}

// ---------------------------------------------------------------------------
// Session and catalogue
// ---------------------------------------------------------------------------

#[derive(Debug, Serialize, ToSchema)]
pub struct ScopeView {
    pub all: bool,
    pub domains: Vec<String>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct AdminSession {
    /// The signed-in mailbox, or the key's name.
    pub actor: String,
    pub is_master: bool,
    /// Whether the caller also has a mailbox (webmail); a user without one never does.
    pub has_mailbox: bool,
    /// Every permission held, with the domains it reaches.
    pub permissions: BTreeMap<String, ScopeView>,
}

/// Who is asking, and what they may administer. 403 for a caller with no
/// admin grant at all: the web server uses this to gate `/admin`.
#[utoipa::path(
    get,
    path = "/api/admin/session",
    tag = "admin",
    responses(
        (status = 200, description = "An admin", body = DataResponse<AdminSession>),
        (status = 401, description = "Not signed in"),
        (status = 403, description = "Signed in, but not an admin")
    )
)]
pub async fn admin_session(
    State(state): State<AppState>,
    principal: Principal,
) -> Result<Response, ApiError> {
    let access = principal.access(&state).await?;
    if !access.is_admin() {
        return Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "Forbidden",
            "This account is not an administrator",
        )
        .code("not_admin"));
    }
    let mut permissions = BTreeMap::new();
    for info in rbac::PERMISSIONS {
        match access.scope(info.key) {
            DomainScope::All => {
                permissions.insert(
                    info.key.to_string(),
                    ScopeView {
                        all: true,
                        domains: Vec::new(),
                    },
                );
            }
            DomainScope::Only(set) if !set.is_empty() => {
                permissions.insert(
                    info.key.to_string(),
                    ScopeView {
                        all: false,
                        domains: set.into_iter().collect(),
                    },
                );
            }
            DomainScope::Only(_) => {}
        }
    }
    Ok(Json(DataResponse {
        data: AdminSession {
            actor: principal.actor(),
            is_master: access.is_master(),
            has_mailbox: matches!(principal, Principal::Mailbox(_)),
            permissions,
        },
    })
    .into_response())
}

#[derive(Debug, Serialize, ToSchema)]
pub struct PermissionView {
    pub key: String,
    /// Applies per domain; otherwise only everywhere.
    pub scoped: bool,
}

/// The permissions a role can be built from.
#[utoipa::path(
    get,
    path = "/api/admin/permissions",
    tag = "admin",
    responses((status = 200, description = "The catalogue", body = ListResponse<PermissionView>))
)]
pub async fn list_permissions(
    State(state): State<AppState>,
    principal: Principal,
) -> Result<Response, ApiError> {
    let access = principal.access(&state).await?;
    if !access.is_admin() {
        return Err(forbidden("admin"));
    }
    let data: Vec<_> = rbac::PERMISSIONS
        .iter()
        .map(|info| PermissionView {
            key: info.key.to_string(),
            scoped: info.scoped,
        })
        .collect();
    let total = data.len() as i64;
    Ok(ListResponse::page(data, Some(total), total as u64, None).into_response())
}

// ---------------------------------------------------------------------------
// Roles
// ---------------------------------------------------------------------------

#[derive(Debug, Serialize, ToSchema)]
pub struct RoleView {
    pub id: Uuid,
    pub name: String,
    pub permissions: Vec<String>,
    /// The built-in master role.
    pub system: bool,
    /// The caller may edit or delete it.
    pub editable: bool,
    pub created_at: DateTime<Utc>,
}

fn can_edit_role(subject: Option<Uuid>, access: &Access, role: &role::Model) -> bool {
    if role.system {
        return false;
    }
    if access.is_master() {
        return true;
    }
    role.owner_user_id.is_some() && role.owner_user_id == subject
}

fn role_view(subject: Option<Uuid>, access: &Access, role: role::Model) -> RoleView {
    RoleView {
        editable: can_edit_role(subject, access, &role),
        permissions: access::role_permissions(&role).into_iter().collect(),
        id: role.id,
        name: role.name,
        system: role.system,
        created_at: role.created_at,
    }
}

fn needs_role_admin(access: &Access) -> Result<(), ApiError> {
    if access.has_any("roles.manage")
        || access.has_any("admins.manage")
        || access.has_any("apikeys.manage")
    {
        Ok(())
    } else {
        Err(forbidden("roles.manage"))
    }
}

/// Every role, for the matrix and for pickers.
#[utoipa::path(
    get,
    path = "/api/admin/roles",
    tag = "admin",
    responses((status = 200, description = "Roles", body = ListResponse<RoleView>))
)]
pub async fn list_roles(
    State(state): State<AppState>,
    principal: Principal,
) -> Result<Response, ApiError> {
    let access = principal.access(&state).await?;
    needs_role_admin(&access)?;
    let subject = principal.subject(&state).await?;
    let roles = role::Entity::find()
        .order_by_asc(role::Column::Name)
        .all(&state.db)
        .await
        .map_err(db_error)?;
    let data: Vec<_> = roles
        .into_iter()
        .map(|role| role_view(subject, &access, role))
        .collect();
    let total = data.len() as i64;
    Ok(ListResponse::page(data, Some(total), total as u64, None).into_response())
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct RoleRequest {
    pub name: String,
    pub permissions: Vec<String>,
}

/// Defines a role. Its permissions must all be held by the caller.
#[utoipa::path(
    post,
    path = "/api/admin/roles",
    tag = "admin",
    request_body = RoleRequest,
    responses(
        (status = 201, description = "Created", body = DataResponse<RoleView>),
        (status = 403, description = "Missing roles.manage, or a permission the caller lacks"),
        (status = 409, description = "The name is taken")
    )
)]
pub async fn create_role(
    State(state): State<AppState>,
    principal: Principal,
    ClientIp(ip): ClientIp,
    Json(body): Json<RoleRequest>,
) -> Result<Response, ApiError> {
    let access = principal.access(&state).await?;
    let subject = principal.subject(&state).await?;
    if !access.has_any("roles.manage") {
        return Err(forbidden("roles.manage"));
    }
    let name = role_name(&body.name)?;
    let permissions = permission_set(&body.permissions)?;
    if !access.can_define(&permissions) {
        return Err(forbidden("every permission in the role"));
    }
    if name.eq_ignore_ascii_case(MASTER_ROLE) {
        return Err(conflict("That role name is reserved"));
    }
    if role::Entity::find()
        .filter(role::Column::Name.eq(&name))
        .one(&state.db)
        .await
        .map_err(db_error)?
        .is_some()
    {
        return Err(conflict("A role with that name exists"));
    }
    let now = Utc::now();
    let row = role::ActiveModel {
        id: Set(Uuid::now_v7()),
        name: Set(name.clone()),
        permissions: Set(access::to_json(&permissions)),
        system: Set(false),
        owner_user_id: Set(subject),
        created_at: Set(now),
        updated_at: Set(now),
    }
    .insert(&state.db)
    .await
    .map_err(db_error)?;
    access::audit(
        &state.db,
        &principal.actor(),
        ip.as_deref(),
        "role.create",
        &format!("role:{name}"),
        Some(serde_json::json!({ "permissions": permissions })),
    )
    .await;
    Ok((
        StatusCode::CREATED,
        Json(DataResponse {
            data: role_view(subject, &access, row),
        }),
    )
        .into_response())
}

/// Every grant and key that uses the role must stay within what the caller
/// may hand out, so changing a role cannot widen someone else's reach.
async fn role_uses_within_reach(
    state: &AppState,
    access: &Access,
    role: &role::Model,
    new_permissions: &BTreeSet<String>,
) -> Result<bool, ApiError> {
    let grants = role_grant::Entity::find()
        .filter(role_grant::Column::RoleId.eq(role.id))
        .all(&state.db)
        .await
        .map_err(db_error)?;
    let keys = api_key::Entity::find()
        .filter(api_key::Column::RoleId.eq(role.id))
        .filter(api_key::Column::RevokedAt.is_null())
        .all(&state.db)
        .await
        .map_err(db_error)?;
    let current = access::role_permissions(role);
    let scopes = grants
        .iter()
        .map(|g| (g.all_domains, domains_of(&g.domains)))
        .chain(keys.iter().map(|k| (k.all_domains, domains_of(&k.domains))));
    for (all, domains) in scopes {
        if !access.can_delegate(&current, all, &domains)
            || !access.can_delegate(new_permissions, all, &domains)
        {
            return Ok(false);
        }
    }
    Ok(true)
}

/// Edits a role the caller may edit.
#[utoipa::path(
    put,
    path = "/api/admin/roles/{id}",
    tag = "admin",
    request_body = RoleRequest,
    params(("id" = Uuid, Path, description = "Role id")),
    responses(
        (status = 200, description = "Updated", body = DataResponse<RoleView>),
        (status = 403, description = "Not allowed"),
        (status = 404, description = "Unknown role")
    )
)]
pub async fn update_role(
    State(state): State<AppState>,
    principal: Principal,
    ClientIp(ip): ClientIp,
    Path(id): Path<Uuid>,
    Json(body): Json<RoleRequest>,
) -> Result<Response, ApiError> {
    let access = principal.access(&state).await?;
    let subject = principal.subject(&state).await?;
    if !access.has_any("roles.manage") {
        return Err(forbidden("roles.manage"));
    }
    let existing = role::Entity::find_by_id(id)
        .one(&state.db)
        .await
        .map_err(db_error)?
        .ok_or_else(|| not_found("Unknown role"))?;
    if existing.system {
        return Err(conflict("The built-in role cannot be changed"));
    }
    if !can_edit_role(subject, &access, &existing) {
        return Err(forbidden("ownership of this role"));
    }
    let name = role_name(&body.name)?;
    let permissions = permission_set(&body.permissions)?;
    if !access.can_define(&permissions) {
        return Err(forbidden("every permission in the role"));
    }
    if name.eq_ignore_ascii_case(MASTER_ROLE) {
        return Err(conflict("That role name is reserved"));
    }
    if let Some(other) = role::Entity::find()
        .filter(role::Column::Name.eq(&name))
        .one(&state.db)
        .await
        .map_err(db_error)?
        && other.id != id
    {
        return Err(conflict("A role with that name exists"));
    }
    if !access.is_master()
        && !role_uses_within_reach(&state, &access, &existing, &permissions).await?
    {
        return Err(forbidden(
            "reach over everyone who holds this role (it is granted beyond your scope)",
        ));
    }
    let mut row: role::ActiveModel = existing.into();
    row.name = Set(name.clone());
    row.permissions = Set(access::to_json(&permissions));
    row.updated_at = Set(Utc::now());
    let updated = row.update(&state.db).await.map_err(db_error)?;
    access::audit(
        &state.db,
        &principal.actor(),
        ip.as_deref(),
        "role.update",
        &format!("role:{name}"),
        Some(serde_json::json!({ "permissions": permissions })),
    )
    .await;
    Ok(Json(DataResponse {
        data: role_view(subject, &access, updated),
    })
    .into_response())
}

/// Deletes a role nobody holds.
#[utoipa::path(
    delete,
    path = "/api/admin/roles/{id}",
    tag = "admin",
    params(("id" = Uuid, Path, description = "Role id")),
    responses(
        (status = 204, description = "Deleted"),
        (status = 403, description = "Not allowed"),
        (status = 409, description = "The role is in use")
    )
)]
pub async fn delete_role(
    State(state): State<AppState>,
    principal: Principal,
    ClientIp(ip): ClientIp,
    Path(id): Path<Uuid>,
) -> Result<Response, ApiError> {
    let access = principal.access(&state).await?;
    let subject = principal.subject(&state).await?;
    if !access.has_any("roles.manage") {
        return Err(forbidden("roles.manage"));
    }
    let existing = role::Entity::find_by_id(id)
        .one(&state.db)
        .await
        .map_err(db_error)?
        .ok_or_else(|| not_found("Unknown role"))?;
    if existing.system {
        return Err(conflict("The built-in role cannot be deleted"));
    }
    if !can_edit_role(subject, &access, &existing) {
        return Err(forbidden("ownership of this role"));
    }
    let in_use = role_grant::Entity::find()
        .filter(role_grant::Column::RoleId.eq(id))
        .one(&state.db)
        .await
        .map_err(db_error)?
        .is_some()
        || api_key::Entity::find()
            .filter(api_key::Column::RoleId.eq(id))
            .filter(api_key::Column::RevokedAt.is_null())
            .one(&state.db)
            .await
            .map_err(db_error)?
            .is_some();
    if in_use {
        return Err(conflict(
            "The role is still granted or used by an API key; revoke those first",
        ));
    }
    role::Entity::delete_by_id(id)
        .exec(&state.db)
        .await
        .map_err(db_error)?;
    access::audit(
        &state.db,
        &principal.actor(),
        ip.as_deref(),
        "role.delete",
        &format!("role:{}", existing.name),
        None,
    )
    .await;
    Ok(StatusCode::NO_CONTENT.into_response())
}

// ---------------------------------------------------------------------------
// Grants
// ---------------------------------------------------------------------------

#[derive(Debug, Serialize, ToSchema)]
pub struct GrantView {
    pub id: Uuid,
    /// The user's login (the mailbox address for a mailbox user).
    pub address: String,
    pub role_id: Uuid,
    pub role_name: String,
    pub all_domains: bool,
    pub domains: Vec<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct GrantRequest {
    /// A mailbox address or a user's login; ignored when editing.
    #[serde(default)]
    pub address: String,
    pub role_id: Uuid,
    #[serde(default)]
    pub all_domains: bool,
    #[serde(default)]
    pub domains: Vec<String>,
}

/// Grants the caller may see: those they may also change.
#[utoipa::path(
    get,
    path = "/api/admin/grants",
    tag = "admin",
    responses((status = 200, description = "Users and their roles", body = ListResponse<GrantView>))
)]
pub async fn list_grants(
    State(state): State<AppState>,
    principal: Principal,
) -> Result<Response, ApiError> {
    let access = principal.access(&state).await?;
    if !access.has_any("admins.manage") {
        return Err(forbidden("admins.manage"));
    }
    let grants = role_grant::Entity::find()
        .order_by_asc(role_grant::Column::CreatedAt)
        .all(&state.db)
        .await
        .map_err(db_error)?;
    let roles: HashMap<Uuid, role::Model> = role::Entity::find()
        .all(&state.db)
        .await
        .map_err(db_error)?
        .into_iter()
        .map(|role| (role.id, role))
        .collect();
    let users: HashMap<Uuid, String> = user::Entity::find()
        .filter(user::Column::Id.is_in(grants.iter().map(|g| g.user_id)))
        .all(&state.db)
        .await
        .map_err(db_error)?
        .into_iter()
        .map(|u| (u.id, u.login))
        .collect();
    let mut data = Vec::new();
    for grant in grants {
        let (Some(role), Some(login)) = (roles.get(&grant.role_id), users.get(&grant.user_id))
        else {
            continue;
        };
        let domains = domains_of(&grant.domains);
        if !may_handle(
            &access,
            "admins.manage",
            &access::role_permissions(role),
            grant.all_domains,
            &domains,
        ) {
            continue;
        }
        data.push(GrantView {
            id: grant.id,
            address: login.clone(),
            role_id: role.id,
            role_name: role.name.clone(),
            all_domains: grant.all_domains,
            domains: domains.into_iter().collect(),
            created_at: grant.created_at,
        });
    }
    let total = data.len() as i64;
    Ok(ListResponse::page(data, Some(total), total.max(1) as u64, None).into_response())
}

fn grant_view(grant: role_grant::Model, role: &role::Model, login: String) -> GrantView {
    GrantView {
        id: grant.id,
        address: login,
        role_id: role.id,
        role_name: role.name.clone(),
        all_domains: grant.all_domains,
        domains: domains_of(&grant.domains).into_iter().collect(),
        created_at: grant.created_at,
    }
}

/// A user found by mailbox address or by login.
async fn find_user(state: &AppState, who: &str) -> Result<user::Model, ApiError> {
    let who = who.trim().to_ascii_lowercase();
    let found = user::Entity::find()
        .filter(user::Column::Login.eq(&who))
        .one(&state.db)
        .await
        .map_err(db_error)?
        .ok_or_else(|| not_found("No user has that address or login"))?;
    if !found.active {
        return Err(conflict("That user is deactivated"));
    }
    Ok(found)
}

/// Gives a user a role over all domains or a list of them.
#[utoipa::path(
    post,
    path = "/api/admin/grants",
    tag = "admin",
    request_body = GrantRequest,
    responses(
        (status = 201, description = "Granted", body = DataResponse<GrantView>),
        (status = 403, description = "Beyond the caller's own reach"),
        (status = 409, description = "Already granted")
    )
)]
pub async fn create_grant(
    State(state): State<AppState>,
    principal: Principal,
    ClientIp(ip): ClientIp,
    Json(body): Json<GrantRequest>,
) -> Result<Response, ApiError> {
    let access = principal.access(&state).await?;
    if !access.has_any("admins.manage") {
        return Err(forbidden("admins.manage"));
    }
    let role = role::Entity::find_by_id(body.role_id)
        .one(&state.db)
        .await
        .map_err(db_error)?
        .ok_or_else(|| not_found("Unknown role"))?;
    let (all, domains) = scope_of(body.all_domains, &body.domains)?;
    if !may_handle(
        &access,
        "admins.manage",
        &access::role_permissions(&role),
        all,
        &domains,
    ) {
        return Err(forbidden(
            "admins.manage and every permission of this role, over those domains",
        ));
    }
    let target = find_user(&state, &body.address).await?;
    if role_grant::Entity::find()
        .filter(role_grant::Column::UserId.eq(target.id))
        .filter(role_grant::Column::RoleId.eq(role.id))
        .one(&state.db)
        .await
        .map_err(db_error)?
        .is_some()
    {
        return Err(conflict(
            "That user already has this role; edit or revoke the grant",
        ));
    }
    let row = role_grant::ActiveModel {
        id: Set(Uuid::now_v7()),
        user_id: Set(target.id),
        role_id: Set(role.id),
        all_domains: Set(all),
        domains: Set(access::to_json(&domains)),
        granted_by: Set(principal.subject(&state).await?),
        created_at: Set(Utc::now()),
    }
    .insert(&state.db)
    .await
    .map_err(db_error)?;
    access::audit(
        &state.db,
        &principal.actor(),
        ip.as_deref(),
        "grant.create",
        &target.login,
        Some(serde_json::json!({ "role": role.name, "all_domains": all, "domains": domains })),
    )
    .await;
    Ok((
        StatusCode::CREATED,
        Json(DataResponse {
            data: grant_view(row, &role, target.login),
        }),
    )
        .into_response())
}

async fn load_grant(
    state: &AppState,
    id: Uuid,
) -> Result<(role_grant::Model, role::Model, user::Model), ApiError> {
    let grant = role_grant::Entity::find_by_id(id)
        .one(&state.db)
        .await
        .map_err(db_error)?
        .ok_or_else(|| not_found("Unknown grant"))?;
    let role = role::Entity::find_by_id(grant.role_id)
        .one(&state.db)
        .await
        .map_err(db_error)?
        .ok_or_else(|| not_found("Unknown role"))?;
    let holder = user::Entity::find_by_id(grant.user_id)
        .one(&state.db)
        .await
        .map_err(db_error)?
        .ok_or_else(|| not_found("Unknown user"))?;
    Ok((grant, role, holder))
}

/// Changes the domains a grant covers.
#[utoipa::path(
    put,
    path = "/api/admin/grants/{id}",
    tag = "admin",
    request_body = GrantRequest,
    params(("id" = Uuid, Path, description = "Grant id")),
    responses(
        (status = 200, description = "Updated", body = DataResponse<GrantView>),
        (status = 403, description = "Beyond the caller's own reach")
    )
)]
pub async fn update_grant(
    State(state): State<AppState>,
    principal: Principal,
    ClientIp(ip): ClientIp,
    Path(id): Path<Uuid>,
    Json(body): Json<GrantRequest>,
) -> Result<Response, ApiError> {
    let access = principal.access(&state).await?;
    if !access.has_any("admins.manage") {
        return Err(forbidden("admins.manage"));
    }
    let (grant, role, holder) = load_grant(&state, id).await?;
    let permissions = access::role_permissions(&role);
    if !may_handle(
        &access,
        "admins.manage",
        &permissions,
        grant.all_domains,
        &domains_of(&grant.domains),
    ) {
        return Err(forbidden("reach over this grant"));
    }
    let (all, domains) = scope_of(body.all_domains, &body.domains)?;
    if !may_handle(&access, "admins.manage", &permissions, all, &domains) {
        return Err(forbidden("reach over those domains"));
    }
    // Narrowing the last master's reach would lock everyone out of global areas.
    if role.system && !all {
        protect_last_master(&state, holder.id).await?;
    }
    let mut row: role_grant::ActiveModel = grant.into();
    row.all_domains = Set(all);
    row.domains = Set(access::to_json(&domains));
    let updated = row.update(&state.db).await.map_err(db_error)?;
    access::audit(
        &state.db,
        &principal.actor(),
        ip.as_deref(),
        "grant.update",
        &holder.login,
        Some(serde_json::json!({ "role": role.name, "all_domains": all, "domains": domains })),
    )
    .await;
    Ok(Json(DataResponse {
        data: grant_view(updated, &role, holder.login),
    })
    .into_response())
}

/// Takes a role back from a user.
#[utoipa::path(
    delete,
    path = "/api/admin/grants/{id}",
    tag = "admin",
    params(("id" = Uuid, Path, description = "Grant id")),
    responses(
        (status = 204, description = "Revoked"),
        (status = 403, description = "Beyond the caller's own reach"),
        (status = 409, description = "It is the last master")
    )
)]
pub async fn delete_grant(
    State(state): State<AppState>,
    principal: Principal,
    ClientIp(ip): ClientIp,
    Path(id): Path<Uuid>,
) -> Result<Response, ApiError> {
    let access = principal.access(&state).await?;
    if !access.has_any("admins.manage") {
        return Err(forbidden("admins.manage"));
    }
    let (grant, role, holder) = load_grant(&state, id).await?;
    if !may_handle(
        &access,
        "admins.manage",
        &access::role_permissions(&role),
        grant.all_domains,
        &domains_of(&grant.domains),
    ) {
        return Err(forbidden("reach over this grant"));
    }
    if role.system && grant.all_domains {
        protect_last_master(&state, holder.id).await?;
    }
    role_grant::Entity::delete_by_id(id)
        .exec(&state.db)
        .await
        .map_err(db_error)?;
    access::audit(
        &state.db,
        &principal.actor(),
        ip.as_deref(),
        "grant.delete",
        &holder.login,
        Some(serde_json::json!({ "role": role.name })),
    )
    .await;
    Ok(StatusCode::NO_CONTENT.into_response())
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

#[derive(Debug, Serialize, ToSchema)]
pub struct UserView {
    pub id: Uuid,
    pub login: String,
    /// The mailbox the user owns; absent for a user with no mailbox.
    pub mailbox: Option<String>,
    pub active: bool,
    /// The roles the user holds (none is fine: a user need not be an admin).
    pub roles: Vec<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateUserRequest {
    pub login: String,
    pub password: String,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct UpdateUserRequest {
    pub password: Option<String>,
    pub active: Option<bool>,
}

const MIN_PASSWORD: usize = 10;

fn valid_login(login: &str) -> bool {
    !login.is_empty()
        && login.chars().count() <= 64
        && login
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_'))
}

/// Everyone who can sign in, with the roles they hold.
#[utoipa::path(
    get,
    path = "/api/admin/users",
    tag = "admin",
    responses((status = 200, description = "Users", body = ListResponse<UserView>))
)]
pub async fn list_users(
    State(state): State<AppState>,
    principal: Principal,
) -> Result<Response, ApiError> {
    principal.require(&state, "users.manage", None).await?;
    let users = user::Entity::find()
        .order_by_asc(user::Column::Login)
        .all(&state.db)
        .await
        .map_err(db_error)?;
    let boxes: HashMap<Uuid, String> = mailbox::Entity::find()
        .all(&state.db)
        .await
        .map_err(db_error)?
        .into_iter()
        .map(|m| (m.user_id, m.address))
        .collect();
    let roles: HashMap<Uuid, String> = role::Entity::find()
        .all(&state.db)
        .await
        .map_err(db_error)?
        .into_iter()
        .map(|r| (r.id, r.name))
        .collect();
    let mut held: HashMap<Uuid, Vec<String>> = HashMap::new();
    for grant in role_grant::Entity::find()
        .all(&state.db)
        .await
        .map_err(db_error)?
    {
        if let Some(name) = roles.get(&grant.role_id) {
            held.entry(grant.user_id).or_default().push(name.clone());
        }
    }
    let data: Vec<_> = users
        .into_iter()
        .map(|u| UserView {
            mailbox: boxes.get(&u.id).cloned(),
            roles: held.remove(&u.id).unwrap_or_default(),
            id: u.id,
            login: u.login,
            active: u.active,
            created_at: u.created_at,
        })
        .collect();
    let total = data.len() as i64;
    Ok(ListResponse::page(data, Some(total), total.max(1) as u64, None).into_response())
}

/// Makes a user that has no mailbox: it signs in with its own password and
/// can never reach webmail. It holds no permission until one is granted.
#[utoipa::path(
    post,
    path = "/api/admin/users",
    tag = "admin",
    request_body = CreateUserRequest,
    responses(
        (status = 201, description = "Created", body = DataResponse<UserView>),
        (status = 409, description = "The login is taken")
    )
)]
pub async fn create_user(
    State(state): State<AppState>,
    principal: Principal,
    ClientIp(ip): ClientIp,
    Json(body): Json<CreateUserRequest>,
) -> Result<Response, ApiError> {
    principal.require(&state, "users.manage", None).await?;
    let login = body.login.trim().to_ascii_lowercase();
    if !valid_login(&login) {
        return Err(bad_request(
            "A login is 1 to 64 characters: letters, digits, dot, dash, underscore",
        ));
    }
    if body.password.chars().count() < MIN_PASSWORD {
        return Err(bad_request(format!(
            "A password needs at least {MIN_PASSWORD} characters"
        )));
    }
    if user::Entity::find()
        .filter(user::Column::Login.eq(&login))
        .one(&state.db)
        .await
        .map_err(db_error)?
        .is_some()
    {
        return Err(conflict("That login is taken"));
    }
    let now = Utc::now();
    let created = user::ActiveModel {
        id: Set(Uuid::now_v7()),
        login: Set(login.clone()),
        password_hash: Set(mailcore::auth::hash_password(&body.password).map_err(db_error)?),
        active: Set(true),
        display_name: Set(None),
        created_at: Set(now),
        updated_at: Set(now),
    }
    .insert(&state.db)
    .await
    .map_err(db_error)?;
    access::audit(
        &state.db,
        &principal.actor(),
        ip.as_deref(),
        "user.create",
        &format!("user:{login}"),
        None,
    )
    .await;
    Ok((
        StatusCode::CREATED,
        Json(DataResponse {
            data: UserView {
                id: created.id,
                login: created.login,
                mailbox: None,
                active: true,
                roles: Vec::new(),
                created_at: created.created_at,
            },
        }),
    )
        .into_response())
}

/// Every grant of the user must be within the caller's reach, so a user that
/// holds more than the caller does cannot be reset or removed by them.
async fn user_within_reach(
    state: &AppState,
    access: &Access,
    user_id: Uuid,
) -> Result<bool, ApiError> {
    let grants = role_grant::Entity::find()
        .filter(role_grant::Column::UserId.eq(user_id))
        .all(&state.db)
        .await
        .map_err(db_error)?;
    for grant in grants {
        let Some(role) = role::Entity::find_by_id(grant.role_id)
            .one(&state.db)
            .await
            .map_err(db_error)?
        else {
            continue;
        };
        if !may_handle(
            access,
            "admins.manage",
            &access::role_permissions(&role),
            grant.all_domains,
            &domains_of(&grant.domains),
        ) {
            return Ok(false);
        }
    }
    Ok(true)
}

/// Sets a user's password or active flag.
#[utoipa::path(
    patch,
    path = "/api/admin/users/{id}",
    tag = "admin",
    request_body = UpdateUserRequest,
    params(("id" = Uuid, Path, description = "User id")),
    responses(
        (status = 200, description = "Updated"),
        (status = 403, description = "Beyond the caller's own reach"),
        (status = 409, description = "It is the last master")
    )
)]
pub async fn update_user(
    State(state): State<AppState>,
    principal: Principal,
    ClientIp(ip): ClientIp,
    Path(id): Path<Uuid>,
    Json(body): Json<UpdateUserRequest>,
) -> Result<Response, ApiError> {
    let access = principal.require(&state, "users.manage", None).await?;
    let existing = user::Entity::find_by_id(id)
        .one(&state.db)
        .await
        .map_err(db_error)?
        .ok_or_else(|| not_found("Unknown user"))?;
    if !user_within_reach(&state, &access, id).await? {
        return Err(forbidden("reach over everything this user holds"));
    }
    if body.active == Some(false) {
        protect_last_master(&state, id).await?;
    }
    let mut row: user::ActiveModel = existing.clone().into();
    if let Some(password) = body.password.as_deref() {
        if password.chars().count() < MIN_PASSWORD {
            return Err(bad_request(format!(
                "A password needs at least {MIN_PASSWORD} characters"
            )));
        }
        row.password_hash = Set(mailcore::auth::hash_password(password).map_err(db_error)?);
    }
    if let Some(active) = body.active {
        row.active = Set(active);
    }
    row.updated_at = Set(Utc::now());
    row.update(&state.db).await.map_err(db_error)?;
    access::audit(
        &state.db,
        &principal.actor(),
        ip.as_deref(),
        "user.update",
        &format!("user:{}", existing.login),
        Some(serde_json::json!({
            "password": body.password.is_some(),
            "active": body.active,
        })),
    )
    .await;
    Ok(StatusCode::NO_CONTENT.into_response())
}

/// Deletes a user that has no mailbox (a mailbox's owner goes with the mailbox).
#[utoipa::path(
    delete,
    path = "/api/admin/users/{id}",
    tag = "admin",
    params(("id" = Uuid, Path, description = "User id")),
    responses(
        (status = 204, description = "Deleted"),
        (status = 403, description = "Beyond the caller's own reach"),
        (status = 409, description = "It owns a mailbox, or is the last master")
    )
)]
pub async fn delete_user(
    State(state): State<AppState>,
    principal: Principal,
    ClientIp(ip): ClientIp,
    Path(id): Path<Uuid>,
) -> Result<Response, ApiError> {
    let access = principal.require(&state, "users.manage", None).await?;
    let existing = user::Entity::find_by_id(id)
        .one(&state.db)
        .await
        .map_err(db_error)?
        .ok_or_else(|| not_found("Unknown user"))?;
    if access::mailbox_of_user(&state.db, id)
        .await
        .map_err(db_error)?
        .is_some()
    {
        return Err(conflict(
            "This user owns a mailbox; delete the mailbox instead",
        ));
    }
    if !user_within_reach(&state, &access, id).await? {
        return Err(forbidden("reach over everything this user holds"));
    }
    protect_last_master(&state, id).await?;
    user::Entity::delete_by_id(id)
        .exec(&state.db)
        .await
        .map_err(db_error)?;
    access::audit(
        &state.db,
        &principal.actor(),
        ip.as_deref(),
        "user.delete",
        &format!("user:{}", existing.login),
        None,
    )
    .await;
    Ok(StatusCode::NO_CONTENT.into_response())
}

// ---------------------------------------------------------------------------
// API keys
// ---------------------------------------------------------------------------

#[derive(Debug, Serialize, ToSchema)]
pub struct ApiKeyView {
    pub id: Uuid,
    pub name: String,
    pub prefix: String,
    pub role_id: Uuid,
    pub role_name: String,
    pub all_domains: bool,
    pub domains: Vec<String>,
    pub created_at: DateTime<Utc>,
    pub last_used_at: Option<DateTime<Utc>>,
    pub revoked_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct CreatedApiKey {
    #[serde(flatten)]
    pub key: ApiKeyView,
    /// The key itself. Shown once; only its hash is stored.
    pub token: String,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct ApiKeyRequest {
    pub name: String,
    pub role_id: Uuid,
    #[serde(default)]
    pub all_domains: bool,
    #[serde(default)]
    pub domains: Vec<String>,
}

fn key_view(key: api_key::Model, role_name: String) -> ApiKeyView {
    ApiKeyView {
        id: key.id,
        name: key.name,
        prefix: key.prefix,
        role_id: key.role_id,
        role_name,
        all_domains: key.all_domains,
        domains: domains_of(&key.domains).into_iter().collect(),
        created_at: key.created_at,
        last_used_at: key.last_used_at,
        revoked_at: key.revoked_at,
    }
}

/// API keys within the caller's reach.
#[utoipa::path(
    get,
    path = "/api/admin/api-keys",
    tag = "admin",
    responses((status = 200, description = "Keys", body = ListResponse<ApiKeyView>))
)]
pub async fn list_api_keys(
    State(state): State<AppState>,
    principal: Principal,
) -> Result<Response, ApiError> {
    let access = principal.access(&state).await?;
    if !access.has_any("apikeys.manage") {
        return Err(forbidden("apikeys.manage"));
    }
    let roles: HashMap<Uuid, role::Model> = role::Entity::find()
        .all(&state.db)
        .await
        .map_err(db_error)?
        .into_iter()
        .map(|role| (role.id, role))
        .collect();
    let keys = api_key::Entity::find()
        .order_by_desc(api_key::Column::CreatedAt)
        .all(&state.db)
        .await
        .map_err(db_error)?;
    let data: Vec<_> = keys
        .into_iter()
        .filter_map(|key| {
            let role = roles.get(&key.role_id)?;
            may_handle(
                &access,
                "apikeys.manage",
                &access::role_permissions(role),
                key.all_domains,
                &domains_of(&key.domains),
            )
            .then(|| key_view(key, role.name.clone()))
        })
        .collect();
    let total = data.len() as i64;
    Ok(ListResponse::page(data, Some(total), total.max(1) as u64, None).into_response())
}

/// Makes a key with a role and scope no wider than the caller's own.
#[utoipa::path(
    post,
    path = "/api/admin/api-keys",
    tag = "admin",
    request_body = ApiKeyRequest,
    responses(
        (status = 201, description = "Created; the token is shown once", body = DataResponse<CreatedApiKey>),
        (status = 403, description = "Beyond the caller's own reach")
    )
)]
pub async fn create_api_key(
    State(state): State<AppState>,
    principal: Principal,
    ClientIp(ip): ClientIp,
    Json(body): Json<ApiKeyRequest>,
) -> Result<Response, ApiError> {
    let access = principal.access(&state).await?;
    if !access.has_any("apikeys.manage") {
        return Err(forbidden("apikeys.manage"));
    }
    let name = body.name.trim();
    if name.is_empty() || name.chars().count() > 64 {
        return Err(bad_request("A key name is 1 to 64 characters"));
    }
    let role = role::Entity::find_by_id(body.role_id)
        .one(&state.db)
        .await
        .map_err(db_error)?
        .ok_or_else(|| not_found("Unknown role"))?;
    let (all, domains) = scope_of(body.all_domains, &body.domains)?;
    if !may_handle(
        &access,
        "apikeys.manage",
        &access::role_permissions(&role),
        all,
        &domains,
    ) {
        return Err(forbidden(
            "apikeys.manage and every permission of this role, over those domains",
        ));
    }
    let (token, prefix) = access::new_key();
    let row = api_key::ActiveModel {
        id: Set(Uuid::now_v7()),
        name: Set(name.to_string()),
        prefix: Set(prefix),
        key_hash: Set(access::hash_key(&token)),
        role_id: Set(role.id),
        all_domains: Set(all),
        domains: Set(access::to_json(&domains)),
        created_by: Set(principal.subject(&state).await?),
        created_at: Set(Utc::now()),
        last_used_at: Set(None),
        revoked_at: Set(None),
    }
    .insert(&state.db)
    .await
    .map_err(db_error)?;
    access::audit(
        &state.db,
        &principal.actor(),
        ip.as_deref(),
        "apikey.create",
        &format!("key:{name}"),
        Some(serde_json::json!({ "role": role.name, "all_domains": all, "domains": domains })),
    )
    .await;
    Ok((
        StatusCode::CREATED,
        Json(DataResponse {
            data: CreatedApiKey {
                key: key_view(row, role.name),
                token,
            },
        }),
    )
        .into_response())
}

/// Revokes a key at once.
#[utoipa::path(
    delete,
    path = "/api/admin/api-keys/{id}",
    tag = "admin",
    params(("id" = Uuid, Path, description = "Key id")),
    responses((status = 204, description = "Revoked"), (status = 403, description = "Not allowed"))
)]
pub async fn revoke_api_key(
    State(state): State<AppState>,
    principal: Principal,
    ClientIp(ip): ClientIp,
    Path(id): Path<Uuid>,
) -> Result<Response, ApiError> {
    let access = principal.access(&state).await?;
    if !access.has_any("apikeys.manage") {
        return Err(forbidden("apikeys.manage"));
    }
    let key = api_key::Entity::find_by_id(id)
        .one(&state.db)
        .await
        .map_err(db_error)?
        .ok_or_else(|| not_found("Unknown API key"))?;
    let role = role::Entity::find_by_id(key.role_id)
        .one(&state.db)
        .await
        .map_err(db_error)?
        .ok_or_else(|| not_found("Unknown role"))?;
    if !may_handle(
        &access,
        "apikeys.manage",
        &access::role_permissions(&role),
        key.all_domains,
        &domains_of(&key.domains),
    ) {
        return Err(forbidden("reach over this key"));
    }
    let name = key.name.clone();
    if key.revoked_at.is_none() {
        let mut row: api_key::ActiveModel = key.into();
        row.revoked_at = Set(Some(Utc::now()));
        row.update(&state.db).await.map_err(db_error)?;
    }
    access::audit(
        &state.db,
        &principal.actor(),
        ip.as_deref(),
        "apikey.revoke",
        &format!("key:{name}"),
        None,
    )
    .await;
    Ok(StatusCode::NO_CONTENT.into_response())
}

// ---------------------------------------------------------------------------
// Audit trail
// ---------------------------------------------------------------------------

#[derive(Debug, Serialize, ToSchema)]
pub struct AuditEntry {
    pub id: Uuid,
    pub actor: String,
    pub action: String,
    pub target: String,
    #[schema(value_type = Option<Object>)]
    pub detail: Option<serde_json::Value>,
    pub ip: Option<String>,
    pub created_at: DateTime<Utc>,
}

impl From<audit_log::Model> for AuditEntry {
    fn from(model: audit_log::Model) -> Self {
        Self {
            id: model.id,
            actor: model.actor,
            action: model.action,
            target: model.target,
            detail: model.detail,
            ip: model.ip,
            created_at: model.created_at,
        }
    }
}

#[derive(Debug, Deserialize, IntoParams)]
pub struct AuditQuery {
    /// Only this actor's entries.
    pub actor: Option<String>,
    /// An action, or a prefix ending in a dot such as `mailbox.`.
    pub action: Option<String>,
    /// Matches the target (case-insensitive substring).
    pub q: Option<String>,
    /// Page size, at most 200 (default 50).
    pub limit: Option<u64>,
    /// The next_cursor of the previous page.
    pub cursor: Option<String>,
}

fn encode_cursor(created_at: DateTime<Utc>, id: Uuid) -> String {
    URL_SAFE_NO_PAD.encode(format!("{}.{id}", created_at.timestamp_micros()))
}

fn decode_cursor(value: &str) -> Option<(DateTime<Utc>, Uuid)> {
    let text = String::from_utf8(URL_SAFE_NO_PAD.decode(value).ok()?).ok()?;
    let (micros, id) = text.split_once('.')?;
    Some((
        DateTime::from_timestamp_micros(micros.parse().ok()?)?,
        Uuid::parse_str(id).ok()?,
    ))
}

fn escape_like(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for ch in value.chars() {
        if matches!(ch, '%' | '_' | '\\') {
            out.push('\\');
        }
        out.push(ch);
    }
    out
}

/// The audit trail, newest first. A domain-scoped admin sees only entries
/// about their own domains.
#[utoipa::path(
    get,
    path = "/api/admin/audit",
    tag = "admin",
    params(AuditQuery),
    responses(
        (status = 200, description = "Audit entries", body = ListResponse<AuditEntry>),
        (status = 403, description = "Missing audit.read")
    )
)]
pub async fn list_audit(
    State(state): State<AppState>,
    principal: Principal,
    Query(query): Query<AuditQuery>,
) -> Result<Response, ApiError> {
    let access = principal.access(&state).await?;
    let scope = access.scope("audit.read");
    if scope.is_empty() {
        return Err(forbidden("audit.read"));
    }
    let limit = query.limit.unwrap_or(DEFAULT_LIMIT).clamp(1, MAX_LIMIT);
    let mut filter = Condition::all();
    if let DomainScope::Only(domains) = &scope {
        filter = filter.add(audit_log::Column::Domain.is_in(domains.iter().cloned()));
    }
    if let Some(actor) = query
        .actor
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
    {
        filter = filter.add(audit_log::Column::Actor.eq(actor));
    }
    if let Some(action) = query
        .action
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
    {
        filter = if action.ends_with('.') {
            filter.add(audit_log::Column::Action.starts_with(action))
        } else {
            filter.add(audit_log::Column::Action.eq(action))
        };
    }
    if let Some(needle) = query.q.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
        filter = filter
            .add(Expr::col(audit_log::Column::Target).ilike(format!("%{}%", escape_like(needle))));
    }
    if let Some(cursor) = query.cursor.as_deref().filter(|v| !v.is_empty()) {
        let (created_at, id) =
            decode_cursor(cursor).ok_or_else(|| bad_request("Malformed cursor"))?;
        filter = filter.add(
            Condition::any()
                .add(audit_log::Column::CreatedAt.lt(created_at))
                .add(
                    Condition::all()
                        .add(audit_log::Column::CreatedAt.eq(created_at))
                        .add(audit_log::Column::Id.lt(id)),
                ),
        );
    }
    let mut rows = audit_log::Entity::find()
        .filter(filter)
        .order_by_desc(audit_log::Column::CreatedAt)
        .order_by_desc(audit_log::Column::Id)
        .limit(limit + 1)
        .all(&state.db)
        .await
        .map_err(db_error)?;
    let next_cursor = if rows.len() as u64 > limit {
        rows.truncate(limit as usize);
        rows.last().map(|row| encode_cursor(row.created_at, row.id))
    } else {
        None
    };
    Ok(ListResponse::page(
        rows.into_iter().map(AuditEntry::from).collect(),
        None,
        limit,
        next_cursor,
    )
    .into_response())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_cursor_round_trips() {
        let at = DateTime::from_timestamp_micros(1_765_000_000_000_001).unwrap();
        let id = Uuid::now_v7();
        assert_eq!(decode_cursor(&encode_cursor(at, id)), Some((at, id)));
        assert_eq!(decode_cursor("%%%"), None);
    }
}
