import type { AdminSession } from "@/lib/admin/types";

/** Whether any grant carries the permission, for showing a menu entry or button. */
export function can(session: AdminSession, permission: string): boolean {
	return permission in session.permissions;
}

/** Whether the permission is held for this domain (all domains, or listed). */
export function canIn(
	session: AdminSession,
	permission: string,
	domain: string,
): boolean {
	const scope = session.permissions[permission];
	if (!scope) return false;
	return scope.all || scope.domains.includes(domain.toLowerCase());
}

/** The domains a permission reaches: null means every domain. */
export function domainsFor(
	session: AdminSession,
	permission: string,
): string[] | null {
	const scope = session.permissions[permission];
	if (!scope) return [];
	return scope.all ? null : scope.domains;
}
