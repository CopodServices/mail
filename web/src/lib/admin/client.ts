import { csrfHeaders, loginHref } from "@/lib/admin/session";
import type {
	AdminSession,
	AdminUser,
	ApiKey,
	AuditEntry,
	CreatedApiKey,
	Domain,
	Grant,
	ListEnvelope,
	Mailbox,
	MailboxUpdate,
	Page,
	PermissionInfo,
	QueueJob,
	Role,
	SpamEngine,
	Stats,
} from "@/lib/admin/types";
import type { Translator } from "@/lib/i18n/utils";

/**
 * The one transport for the admin API. The bundle is served from the same
 * origin as /api/* (nginx forwards it), so the httpOnly session cookie rides
 * along with credentials: "same-origin"; writes add the CSRF header. A 401
 * means the session is gone, so the browser returns to the login page.
 */
export class ApiError extends Error {
	constructor(
		message: string,
		readonly status: number,
		readonly code?: string,
		/** True when `message` is the server's own sentence, not our fallback. */
		readonly hasDetail = false,
	) {
		super(message);
		this.name = "ApiError";
	}
}

/** The sentence in an RFC 9457 problem body, or null when it has none. */
export function problemDetail(body: unknown): string | null {
	if (body && typeof body === "object") {
		const problem = body as { detail?: unknown; title?: unknown };
		if (typeof problem.detail === "string" && problem.detail)
			return problem.detail;
		if (typeof problem.title === "string" && problem.title)
			return problem.title;
	}
	return null;
}

/** The server's sentence, or an English fallback (the UI translates its own). */
export function problemMessage(status: number, body: unknown): string {
	const detail = problemDetail(body);
	if (detail) return detail;
	if (status === 0) return "The admin API is unreachable";
	return `Request failed (${status})`;
}

/**
 * What to show for a failed call: the server's own sentence as is (it is only
 * available in English), or our translated fallback.
 */
export function errorMessage(error: unknown, t: Translator): string {
	if (error instanceof ApiError) {
		if (error.hasDetail) return error.message;
		return error.status === 0
			? t("admin.error.unreachable")
			: t("admin.error.requestFailed", { status: error.status });
	}
	return error instanceof Error ? error.message : String(error);
}

/** `/api/a/b` with every segment encoded, so an address stays one segment. */
export function apiPath(...segments: string[]): string {
	return `/api/${segments.map((segment) => encodeURIComponent(segment)).join("/")}`;
}

/** A query string from the set values only. */
export function query(
	params: Record<string, string | number | undefined | null>,
): string {
	const search = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		if (value === undefined || value === null || value === "") continue;
		search.set(key, String(value));
	}
	const text = search.toString();
	return text ? `?${text}` : "";
}

type Options = { redirectOnUnauthorized?: boolean };

export async function request<T>(
	method: string,
	path: string,
	body?: unknown,
	{ redirectOnUnauthorized = true }: Options = {},
): Promise<T> {
	const headers = new Headers(csrfHeaders(method));
	if (body !== undefined) headers.set("Content-Type", "application/json");
	let response: Response;
	try {
		response = await fetch(path, {
			method,
			headers,
			credentials: "same-origin",
			body: body === undefined ? undefined : JSON.stringify(body),
		});
	} catch {
		throw new ApiError(problemMessage(0, null), 0);
	}
	if (response.status === 401 && redirectOnUnauthorized) {
		if (typeof window !== "undefined") {
			window.location.replace(
				loginHref(window.location.pathname + window.location.search),
			);
		}
	}
	const text = await response.text();
	let parsed: unknown = null;
	if (text) {
		try {
			parsed = JSON.parse(text);
		} catch {
			parsed = null;
		}
	}
	if (!response.ok) {
		const code =
			parsed && typeof parsed === "object" && "code" in parsed
				? String((parsed as { code: unknown }).code)
				: undefined;
		throw new ApiError(
			problemMessage(response.status, parsed),
			response.status,
			code,
			problemDetail(parsed) !== null,
		);
	}
	return parsed as T;
}

const data = <T>(envelope: { data: T }) => envelope.data;
const page = <T>(envelope: ListEnvelope<T>): Page<T> => ({
	items: envelope.data,
	nextCursor: envelope.meta?.next_cursor ?? null,
	total: envelope.meta?.total,
});

type SessionWire = {
	actor: string;
	is_master: boolean;
	has_mailbox: boolean;
	permissions: Record<string, { all: boolean; domains: string[] }>;
};

export type SessionState =
	| { kind: "admin"; session: AdminSession }
	| { kind: "forbidden" }
	| { kind: "anonymous" };

export const api = {
	session: {
		/** Who is asking: an admin, a signed-in non-admin (403), or nobody (401). */
		async get(): Promise<SessionState> {
			try {
				const wire = data(
					await request<{ data: SessionWire }>(
						"GET",
						"/api/admin/session",
						undefined,
						{ redirectOnUnauthorized: false },
					),
				);
				return {
					kind: "admin",
					session: {
						actor: wire.actor,
						isMaster: wire.is_master,
						hasMailbox: wire.has_mailbox,
						permissions: wire.permissions,
					},
				};
			} catch (error) {
				if (error instanceof ApiError) {
					if (error.status === 401) return { kind: "anonymous" };
					if (error.status === 403) return { kind: "forbidden" };
				}
				throw error;
			}
		},
		async signOut(): Promise<void> {
			await request("DELETE", "/api/session", undefined, {
				redirectOnUnauthorized: false,
			});
		},
	},
	stats: async () => data(await request<{ data: Stats }>("GET", "/api/stats")),
	spam: async () =>
		data(await request<{ data: SpamEngine }>("GET", "/api/spam/engine")),
	domains: {
		list: async () =>
			(await request<ListEnvelope<Domain>>("GET", "/api/domains")).data,
		create: async (name: string) =>
			data(await request<{ data: Domain }>("POST", "/api/domains", { name })),
		setActive: async (name: string, active: boolean) =>
			data(
				await request<{ data: Domain }>("PATCH", apiPath("domains", name), {
					active,
				}),
			),
		setLimits: async (
			name: string,
			limits: { quota_bytes: number; max_mailboxes: number },
		) =>
			data(
				await request<{ data: Domain }>(
					"PATCH",
					apiPath("domains", name),
					limits,
				),
			),
		remove: (name: string) => request<void>("DELETE", apiPath("domains", name)),
	},
	mailboxes: {
		list: async (domain?: string) =>
			(
				await request<ListEnvelope<Mailbox>>(
					"GET",
					`/api/mailboxes${query({ domain, managed: "true" })}`,
				)
			).data,
		create: async (input: {
			address: string;
			password: string;
			quota_bytes: number;
		}) =>
			data(await request<{ data: Mailbox }>("POST", "/api/mailboxes", input)),
		update: async (address: string, patch: MailboxUpdate) =>
			data(
				await request<{ data: Mailbox }>(
					"PATCH",
					apiPath("mailboxes", address),
					patch,
				),
			),
		remove: (address: string) =>
			request<void>("DELETE", apiPath("mailboxes", address)),
	},
	queue: {
		list: async (params: {
			status?: string;
			q?: string;
			cursor?: string | null;
		}) =>
			page(
				await request<ListEnvelope<QueueJob>>(
					"GET",
					`/api/queue${query({ ...params, limit: 50 })}`,
				),
			),
		retry: async (id: string) =>
			data(
				await request<{ data: QueueJob }>(
					"POST",
					apiPath("queue", id, "retry"),
				),
			),
		cancel: async (id: string) =>
			data(
				await request<{ data: QueueJob }>(
					"POST",
					apiPath("queue", id, "cancel"),
				),
			),
	},
	audit: {
		list: async (params: {
			actor?: string;
			action?: string;
			q?: string;
			cursor?: string | null;
		}) =>
			page(
				await request<ListEnvelope<AuditEntry>>(
					"GET",
					`/api/admin/audit${query({ ...params, limit: 50 })}`,
				),
			),
	},
	permissions: async () =>
		(
			await request<ListEnvelope<PermissionInfo>>(
				"GET",
				"/api/admin/permissions",
			)
		).data,
	roles: {
		list: async () =>
			(await request<ListEnvelope<Role>>("GET", "/api/admin/roles")).data,
		create: async (input: { name: string; permissions: string[] }) =>
			data(await request<{ data: Role }>("POST", "/api/admin/roles", input)),
		update: async (
			id: string,
			input: { name: string; permissions: string[] },
		) =>
			data(
				await request<{ data: Role }>(
					"PUT",
					apiPath("admin", "roles", id),
					input,
				),
			),
		remove: (id: string) =>
			request<void>("DELETE", apiPath("admin", "roles", id)),
	},
	users: {
		list: async () =>
			(await request<ListEnvelope<AdminUser>>("GET", "/api/admin/users")).data,
		create: async (input: { login: string; password: string }) =>
			data(
				await request<{ data: AdminUser }>("POST", "/api/admin/users", input),
			),
		update: (id: string, input: { password?: string; active?: boolean }) =>
			request<void>("PATCH", apiPath("admin", "users", id), input),
		remove: (id: string) =>
			request<void>("DELETE", apiPath("admin", "users", id)),
	},
	grants: {
		list: async () =>
			(await request<ListEnvelope<Grant>>("GET", "/api/admin/grants")).data,
		create: async (input: {
			address: string;
			role_id: string;
			all_domains: boolean;
			domains: string[];
		}) =>
			data(await request<{ data: Grant }>("POST", "/api/admin/grants", input)),
		update: async (
			id: string,
			input: { role_id: string; all_domains: boolean; domains: string[] },
		) =>
			data(
				await request<{ data: Grant }>(
					"PUT",
					apiPath("admin", "grants", id),
					input,
				),
			),
		remove: (id: string) =>
			request<void>("DELETE", apiPath("admin", "grants", id)),
	},
	apiKeys: {
		list: async () =>
			(await request<ListEnvelope<ApiKey>>("GET", "/api/admin/api-keys")).data,
		create: async (input: {
			name: string;
			role_id: string;
			all_domains: boolean;
			domains: string[];
		}) =>
			data(
				await request<{ data: CreatedApiKey }>(
					"POST",
					"/api/admin/api-keys",
					input,
				),
			),
		revoke: (id: string) =>
			request<void>("DELETE", apiPath("admin", "api-keys", id)),
	},
};
