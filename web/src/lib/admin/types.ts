/** Shapes of the admin API (mail data is relayed from the mail API as is). */

export type Meta = { total?: number; limit?: number; next_cursor?: string };
export type ListEnvelope<T> = { data: T[]; meta?: Meta };
export type Page<T> = { items: T[]; nextCursor: string | null; total?: number };

export type ScopeView = { all: boolean; domains: string[] };

/** Who is signed in to the admin area and what they may administer. */
export type AdminSession = {
	actor: string;
	isMaster: boolean;
	/** False for a user with no mailbox: it has no webmail to go back to. */
	hasMailbox: boolean;
	/** Every permission held, with the domains it reaches. */
	permissions: Record<string, ScopeView>;
};

export type PermissionInfo = { key: string; scoped: boolean };

export type Role = {
	id: string;
	name: string;
	permissions: string[];
	system: boolean;
	editable: boolean;
	created_at: string;
};

export type AdminUser = {
	id: string;
	login: string;
	/** The mailbox the user owns; null for a user with no mailbox. */
	mailbox: string | null;
	active: boolean;
	roles: string[];
	created_at: string;
};

export type Grant = {
	id: string;
	address: string;
	role_id: string;
	role_name: string;
	all_domains: boolean;
	domains: string[];
	created_at: string;
};

export type ApiKey = {
	id: string;
	name: string;
	prefix: string;
	role_id: string;
	role_name: string;
	all_domains: boolean;
	domains: string[];
	created_at: string;
	last_used_at: string | null;
	revoked_at: string | null;
};

export type CreatedApiKey = ApiKey & { token: string };

export type Domain = {
	id: string;
	name: string;
	active: boolean;
	created_at?: string;
	mailbox_count: number;
	/** Storage the domain's mailboxes may be given in total; 0 is unlimited. */
	quota_bytes: number;
	/** Mailboxes the domain may hold; 0 is unlimited. */
	max_mailboxes: number;
	/** Quota already handed out to its mailboxes. */
	allocated_bytes: number;
	/** Bytes its mailboxes hold now. */
	used_bytes: number;
};

export type Mailbox = {
	id: string;
	address: string;
	active: boolean;
	created_at: string;
	signature: string | null;
	display_name: string | null;
	forward_to: string | null;
	quota_bytes: number;
	used_bytes: number;
};

export type MailboxUpdate = Partial<{
	password: string;
	quota_bytes: number;
	active: boolean;
	forward_to: string | null;
	display_name: string | null;
	signature: string | null;
}>;

export type QueueStatus = "pending" | "sending" | "sent" | "failed";

export type Stats = {
	domains: number;
	active_domains: number;
	mailboxes: number;
	active_mailboxes: number;
	storage_bytes: number;
	messages: number;
	quarantined: number;
	received_24h: number;
	received_7d: number;
	delivered_24h: number;
	delivered_7d: number;
	failed_24h: number;
	queue: Record<QueueStatus, number>;
};

export type QueueJob = {
	id: string;
	mailbox_id: string | null;
	envelope_from: string;
	recipients: string[];
	message_id: string | null;
	subject: string | null;
	status: QueueStatus;
	attempts: number;
	next_attempt_at: string;
	last_error: string | null;
	scheduled: boolean;
	created_at: string;
	updated_at: string;
};

export type AuditEntry = {
	id: string;
	actor: string;
	action: string;
	target: string;
	detail: Record<string, unknown> | null;
	ip: string | null;
	created_at: string;
};

export type SpamEngine = {
	mode: "off" | "log" | "quarantine";
	enabled: boolean;
	junk_threshold: number;
	discard_threshold: number;
	reject_threshold: number;
	allow_reject: boolean;
	dnsbl_zones: string[];
	greylist: boolean;
	greylist_delay_secs: number;
	ratelimit: boolean;
	ratelimit_max: number;
	redis: boolean;
	clamav: boolean;
	olefy: boolean;
	tika: boolean;
	pyzor: boolean;
	rules: number;
	traps: number;
	rules_url: boolean;
	classifier_min_samples: number;
};
