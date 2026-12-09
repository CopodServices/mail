/** The admin area shares the webmail's session; only the paths differ. */
export { csrfHeaders } from "@/lib/api/session-utils";

import { loginHref as webLoginHref } from "@/lib/api/session-utils";

export const ADMIN_HOME = "/admin";

/** The login URL that returns to `from` (an /admin path) after signing in. */
export function loginHref(from: string | null | undefined): string {
	return webLoginHref(from);
}
