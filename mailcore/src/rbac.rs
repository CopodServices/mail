//! Role-based access for the admin surface: a fixed catalogue of permissions,
//! roles that are sets of them, and grants that give a role to a mailbox (or an
//! API key) for every domain or for a list of them.
//!
//! This module is pure logic. The server loads grants from the database into an
//! [`Access`] and asks it, so the rules (scoping and anti-escalation) can be
//! tested without one.

use std::collections::BTreeSet;

/// One permission of the catalogue.
#[derive(Debug, Clone, Copy)]
pub struct PermissionInfo {
    pub key: &'static str,
    /// Applies per domain. A global-only permission (instance statistics, the
    /// queue, ...) is only effective from a grant that covers every domain.
    pub scoped: bool,
}

const fn p(key: &'static str, scoped: bool) -> PermissionInfo {
    PermissionInfo { key, scoped }
}

/// Every permission there is. Roles can only be built from these.
pub const PERMISSIONS: &[PermissionInfo] = &[
    p("domains.read", true),
    p("domains.create", false),
    p("domains.update", true),
    p("domains.delete", true),
    // Storage quota and mailbox cap of a whole domain: set by the master side only,
    // never by the operators who divide that quota among mailboxes.
    p("domains.limits", false),
    p("mailboxes.read", true),
    p("mailboxes.create", true),
    p("mailboxes.update", true),
    // Dividing a domain's storage quota among its mailboxes, apart from other edits.
    p("mailboxes.quota", true),
    p("mailboxes.delete", true),
    p("mailboxes.reset_password", true),
    p("roles.manage", true),
    p("admins.manage", true),
    p("users.manage", false),
    p("apikeys.manage", true),
    p("audit.read", true),
    p("stats.read", false),
    p("queue.read", false),
    p("queue.manage", false),
    p("spam.read", false),
    p("mail.access", false),
];

/// The name of the built-in role holding every permission.
pub const MASTER_ROLE: &str = "master";

pub fn info(key: &str) -> Option<&'static PermissionInfo> {
    PERMISSIONS.iter().find(|permission| permission.key == key)
}

pub fn is_valid(key: &str) -> bool {
    info(key).is_some()
}

pub fn is_scoped(key: &str) -> bool {
    info(key).is_some_and(|permission| permission.scoped)
}

pub fn all_permissions() -> BTreeSet<String> {
    PERMISSIONS.iter().map(|p| p.key.to_string()).collect()
}

/// Lowercases and de-duplicates a list of domain names, refusing anything that
/// is not a plausible host name.
pub fn normalize_domains(values: &[String]) -> Result<BTreeSet<String>, String> {
    let mut out = BTreeSet::new();
    for value in values {
        let domain = value.trim().trim_end_matches('.').to_ascii_lowercase();
        let valid = !domain.is_empty()
            && domain.len() <= 253
            && domain.contains('.')
            && domain
                .chars()
                .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-'))
            && !domain.starts_with(['.', '-'])
            && !domain.contains("..");
        if !valid {
            return Err(format!("\"{}\" is not a valid domain name", value.trim()));
        }
        out.insert(domain);
    }
    Ok(out)
}

/// A role given to someone, with the domains it covers.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Grant {
    pub permissions: BTreeSet<String>,
    pub all_domains: bool,
    /// Lowercased; ignored when `all_domains` is set.
    pub domains: BTreeSet<String>,
    /// The grant is of the built-in master role.
    pub master: bool,
}

impl Grant {
    fn covers(&self, domain: &str) -> bool {
        self.all_domains || self.domains.contains(&domain.to_ascii_lowercase())
    }
}

/// The domains a permission reaches.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DomainScope {
    All,
    Only(BTreeSet<String>),
}

impl DomainScope {
    pub fn contains(&self, domain: &str) -> bool {
        match self {
            DomainScope::All => true,
            DomainScope::Only(set) => set.contains(&domain.to_ascii_lowercase()),
        }
    }

    pub fn is_empty(&self) -> bool {
        matches!(self, DomainScope::Only(set) if set.is_empty())
    }
}

/// Everything a caller may do: the union of its grants.
#[derive(Debug, Clone, Default)]
pub struct Access {
    pub grants: Vec<Grant>,
}

impl Access {
    pub fn new(grants: Vec<Grant>) -> Self {
        Self { grants }
    }

    /// Holds at least one grant, so may open the admin area at all.
    pub fn is_admin(&self) -> bool {
        !self.grants.is_empty()
    }

    pub fn is_master(&self) -> bool {
        self.grants.iter().any(|grant| grant.master)
    }

    /// Whether a grant covering every domain carries `permission`.
    pub fn has_global(&self, permission: &str) -> bool {
        self.grants
            .iter()
            .any(|grant| grant.all_domains && grant.permissions.contains(permission))
    }

    /// Whether `permission` is held for `domain`. A global-only permission is
    /// held for no particular domain, only everywhere.
    pub fn has(&self, permission: &str, domain: &str) -> bool {
        if !is_scoped(permission) {
            return self.has_global(permission);
        }
        self.grants
            .iter()
            .any(|grant| grant.permissions.contains(permission) && grant.covers(domain))
    }

    /// Whether any grant carries `permission`, whatever its domains. For
    /// showing a menu entry, never for deciding a change.
    pub fn has_any(&self, permission: &str) -> bool {
        if !is_scoped(permission) {
            return self.has_global(permission);
        }
        self.grants
            .iter()
            .any(|grant| grant.permissions.contains(permission))
    }

    /// The domains `permission` reaches, for filtering a list.
    pub fn scope(&self, permission: &str) -> DomainScope {
        if !is_scoped(permission) {
            return if self.has_global(permission) {
                DomainScope::All
            } else {
                DomainScope::Only(BTreeSet::new())
            };
        }
        let mut only = BTreeSet::new();
        for grant in &self.grants {
            if !grant.permissions.contains(permission) {
                continue;
            }
            if grant.all_domains {
                return DomainScope::All;
            }
            only.extend(grant.domains.iter().cloned());
        }
        DomainScope::Only(only)
    }

    /// Every permission key held, in any scope.
    pub fn permissions(&self) -> BTreeSet<String> {
        self.grants
            .iter()
            .flat_map(|grant| grant.permissions.iter().cloned())
            .collect()
    }

    /// Whether this caller may define a role made of `permissions`: it must
    /// hold every one of them itself, so a role can never out-rank its author.
    pub fn can_define(&self, permissions: &BTreeSet<String>) -> bool {
        permissions.iter().all(|permission| {
            is_valid(permission)
                && if is_scoped(permission) {
                    self.has_any(permission)
                } else {
                    self.has_global(permission)
                }
        })
    }

    /// Whether this caller may hand `permissions` out for the given scope:
    /// each scoped permission for every listed domain, each global-only one
    /// only with all domains (and only from a caller who holds it globally).
    pub fn can_delegate(
        &self,
        permissions: &BTreeSet<String>,
        all_domains: bool,
        domains: &BTreeSet<String>,
    ) -> bool {
        permissions.iter().all(|permission| {
            if !is_valid(permission) {
                return false;
            }
            if !is_scoped(permission) {
                return self.has_global(permission);
            }
            if all_domains {
                return self.has_global(permission);
            }
            domains.iter().all(|domain| self.has(permission, domain))
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn set(items: &[&str]) -> BTreeSet<String> {
        items.iter().map(|item| item.to_string()).collect()
    }

    fn grant(perms: &[&str], all: bool, domains: &[&str]) -> Grant {
        Grant {
            permissions: set(perms),
            all_domains: all,
            domains: set(domains),
            master: false,
        }
    }

    fn master() -> Access {
        Access::new(vec![Grant {
            permissions: all_permissions(),
            all_domains: true,
            domains: BTreeSet::new(),
            master: true,
        }])
    }

    #[test]
    fn a_scoped_permission_holds_only_for_its_domains() {
        let access = Access::new(vec![grant(&["mailboxes.read"], false, &["a.test"])]);
        assert!(access.has("mailboxes.read", "a.test"));
        assert!(access.has("mailboxes.read", "A.TEST"));
        assert!(!access.has("mailboxes.read", "b.test"));
        assert!(!access.has("mailboxes.create", "a.test"));
        assert_eq!(
            access.scope("mailboxes.read"),
            DomainScope::Only(set(&["a.test"]))
        );
    }

    #[test]
    fn a_global_only_permission_needs_an_all_domains_grant() {
        let scoped = Access::new(vec![grant(&["stats.read"], false, &["a.test"])]);
        assert!(!scoped.has("stats.read", "a.test"));
        assert!(!scoped.has_any("stats.read"));
        let global = Access::new(vec![grant(&["stats.read"], true, &[])]);
        assert!(global.has_global("stats.read"));
        assert_eq!(global.scope("stats.read"), DomainScope::All);
    }

    #[test]
    fn grants_union() {
        let access = Access::new(vec![
            grant(&["mailboxes.read"], false, &["a.test"]),
            grant(&["mailboxes.read"], false, &["b.test"]),
        ]);
        assert_eq!(
            access.scope("mailboxes.read"),
            DomainScope::Only(set(&["a.test", "b.test"]))
        );
        assert!(!Access::default().is_admin());
    }

    #[test]
    fn a_role_cannot_outrank_its_author() {
        let sub = Access::new(vec![grant(
            &["mailboxes.read", "roles.manage"],
            false,
            &["a.test"],
        )]);
        assert!(sub.can_define(&set(&["mailboxes.read"])));
        assert!(!sub.can_define(&set(&["mailboxes.read", "mailboxes.delete"])));
        assert!(!sub.can_define(&set(&["not.a.permission"])));
        assert!(master().can_define(&all_permissions()));
    }

    #[test]
    fn delegation_stays_inside_the_callers_scope() {
        let sub = Access::new(vec![grant(
            &["mailboxes.read", "mailboxes.create", "stats.read"],
            false,
            &["a.test", "b.test"],
        )]);
        let read = set(&["mailboxes.read"]);
        assert!(sub.can_delegate(&read, false, &set(&["a.test"])));
        assert!(!sub.can_delegate(&read, false, &set(&["a.test", "c.test"])));
        assert!(!sub.can_delegate(&read, true, &BTreeSet::new()));
        // stats.read is global-only and this caller holds it for two domains only.
        assert!(!sub.can_delegate(&set(&["stats.read"]), false, &set(&["a.test"])));
        assert!(master().can_delegate(&set(&["stats.read"]), true, &BTreeSet::new()));
    }

    #[test]
    fn domains_are_normalised_and_checked() {
        let ok = normalize_domains(&[" A.Test ".into(), "a.test.".into()]).unwrap();
        assert_eq!(ok, set(&["a.test"]));
        for bad in ["", "nodot", "a..test", "-a.test", "a b.test"] {
            assert!(normalize_domains(&[bad.into()]).is_err(), "{bad}");
        }
    }
}
