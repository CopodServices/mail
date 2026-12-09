/**
 * Session cookie plumbing. The admin API sets an httpOnly session cookie and a
 * readable CSRF cookie; writes send the CSRF value back in X-CSRF-Token.
 */
export const CSRF_COOKIE = "cpod_admin_csrf";
export const LOGIN_PATH = "/login/";
export const HOME_PATH = "/";

const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"];

/** Reads one cookie value, defaulting to document.cookie in the browser. */
export function readCookie(name: string, cookie?: string): string | null {
	const source =
		cookie ?? (typeof document === "undefined" ? "" : document.cookie);
	for (const part of source.split(";")) {
		const index = part.indexOf("=");
		if (index === -1) continue;
		if (part.slice(0, index).trim() !== name) continue;
		return decodeURIComponent(part.slice(index + 1).trim());
	}
	return null;
}

/** The CSRF header a write needs, or nothing for a read. */
export function csrfHeaders(
	method: string,
	cookie?: string,
): Record<string, string> {
	if (SAFE_METHODS.includes(method.toUpperCase())) return {};
	const token = readCookie(CSRF_COOKIE, cookie);
	return token ? { "X-CSRF-Token": token } : {};
}

/**
 * Where to go after signing in: only a same-site path, never another origin
 * (`//evil.example` or `https://...`) or the login page itself.
 */
export function safeNext(next: string | null | undefined): string {
	if (!next || !next.startsWith("/") || next.startsWith("//")) return HOME_PATH;
	if (next.startsWith("/\\")) return HOME_PATH;
	if (next.replace(/\/+$/, "") === LOGIN_PATH.replace(/\/+$/, ""))
		return HOME_PATH;
	return next;
}

/** The login URL that brings the admin back to `from` afterwards. */
export function loginHref(from: string | null | undefined): string {
	const next = safeNext(from);
	return next === HOME_PATH
		? LOGIN_PATH
		: `${LOGIN_PATH}?next=${encodeURIComponent(next)}`;
}
