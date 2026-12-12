import { apiFetch } from "@/lib/api/client";
import type {
	BulkMessageAction,
	ClientConnection,
	MailboxStorage,
	SpamListKind,
	SpamSettings,
} from "./types";

/**
 * Typed helpers for the mail API's write endpoints, built on the transport in
 * ./client.ts (cookies, CSRF, 401 handling) — the only place a request is sent.
 *
 * The API is the source of truth: requests use its vocabulary (snake_case
 * bodies, data/meta envelopes) and these helpers unwrap the envelope so the UI
 * keeps working with plain values.
 */

type Envelope<T> = { data?: T };

const JSON_HEADERS = { "Content-Type": "application/json" };

type ApiSpamSettings = {
	threshold?: number | null;
	default_threshold?: number;
	allow?: string[];
	block?: string[];
};

function toSpamSettings(data: ApiSpamSettings): SpamSettings {
	return {
		threshold: data.threshold ?? null,
		defaultThreshold: data.default_threshold ?? 5,
		allow: data.allow ?? [],
		block: data.block ?? [],
	};
}

/** This mailbox's junk threshold and sender allow/block lists. */
export async function fetchSpamSettings(): Promise<SpamSettings> {
	const response = await apiFetch("/api/settings/spam");
	if (!response.ok) throw new Error("Unable to load the spam settings");
	const body = (await response.json()) as { data?: ApiSpamSettings };
	if (!body.data) throw new Error("Unable to load the spam settings");
	return toSpamSettings(body.data);
}

/** Sets this mailbox's junk threshold; null follows the global default. */
export async function updateSpamThreshold(
	threshold: number | null,
): Promise<SpamSettings> {
	const response = await apiFetch("/api/settings/spam", {
		method: "PATCH",
		headers: JSON_HEADERS,
		body: JSON.stringify({ threshold }),
	});
	if (!response.ok) throw new Error("Unable to save the spam threshold");
	const body = (await response.json()) as { data?: ApiSpamSettings };
	if (!body.data) throw new Error("Unable to save the spam threshold");
	return toSpamSettings(body.data);
}

/** Adds a sender to the allow or block list, or clears both with "none". */
export async function updateSpamList(
	address: string,
	kind: SpamListKind,
): Promise<void> {
	const response = await apiFetch("/api/contacts/spam-list", {
		method: "POST",
		headers: JSON_HEADERS,
		body: JSON.stringify({ address, kind }),
	});
	if (!response.ok) throw new Error("Unable to update the spam list");
}

export async function setMessageRead(
	messageId: string,
	read: boolean,
): Promise<void> {
	const response = await apiFetch("/api/messages/" + messageId + "/read", {
		method: "POST",
		headers: JSON_HEADERS,
		body: JSON.stringify({ read }),
	});
	if (!response.ok) throw new Error("Unable to update message");
}

export async function setMessageStarred(
	messageId: string,
	starred: boolean,
): Promise<boolean> {
	const response = await apiFetch("/api/messages/" + messageId + "/star", {
		method: "POST",
		headers: JSON_HEADERS,
		body: JSON.stringify({ starred }),
	});
	if (!response.ok) throw new Error("Unable to update message");
	const body = (await response.json()) as Envelope<{ starred: boolean }>;
	return body.data?.starred ?? starred;
}

export async function bulkMessageAction(
	messageIds: string[],
	action: BulkMessageAction,
	folderId?: string | null,
): Promise<void> {
	const response = await apiFetch("/api/messages/bulk", {
		method: "POST",
		headers: JSON_HEADERS,
		body: JSON.stringify({
			message_ids: messageIds,
			action,
			folder: folderId ?? null,
		}),
	});
	if (!response.ok) throw new Error("Unable to update messages");
}

type SendMessageInput = {
	from: string;
	to: string[];
	cc?: string[];
	bcc?: string[];
	subject: string;
	text?: string;
	html?: string;
	/** Draft whose stored attachments go out with the message. */
	draftId?: string | null;
	/** The message this one answers, and its ancestor chain. */
	inReplyTo?: string | null;
	references?: string | null;
	/** Send no earlier than this time; the message waits in Scheduled until then. */
	scheduledAt?: string | null;
};

export async function sendMessage(input: SendMessageInput): Promise<{
	stored: number;
	queued: number;
	scheduled?: boolean;
}> {
	const response = await apiFetch("/api/send", {
		method: "POST",
		headers: JSON_HEADERS,
		body: JSON.stringify({
			from: input.from,
			to: input.to,
			cc: input.cc ?? [],
			bcc: input.bcc ?? [],
			subject: input.subject,
			text: input.text,
			html: input.html,
			draft_id: input.draftId ?? null,
			in_reply_to: input.inReplyTo ?? null,
			references_header: input.references ?? null,
			scheduled_at: input.scheduledAt ?? null,
		}),
	});
	if (!response.ok) throw new Error("Unable to send message");
	const body = (await response.json()) as Envelope<{
		stored: number;
		queued: number;
		scheduled?: boolean;
	}>;
	return body.data ?? { stored: 0, queued: 0, scheduled: false };
}

type ApiFolder = {
	id: string;
	name: string;
	kind: string;
	color?: string | null;
};

export async function fetchFolders(mailboxId: string): Promise<ApiFolder[]> {
	const params = new URLSearchParams({ mailbox_id: mailboxId });
	const response = await apiFetch("/api/folders?" + params.toString());
	if (!response.ok) throw new Error("Unable to load folders");
	const body = (await response.json()) as { data?: ApiFolder[] };
	return body.data ?? [];
}

export async function createFolder(
	mailboxId: string,
	name: string,
	color: string,
): Promise<ApiFolder> {
	const response = await apiFetch("/api/folders", {
		method: "POST",
		headers: JSON_HEADERS,
		body: JSON.stringify({ mailbox_id: mailboxId, name, color }),
	});
	if (!response.ok) throw new Error("Unable to create folder");
	const body = (await response.json()) as { data?: ApiFolder };
	if (!body.data) throw new Error("Unable to create folder");
	return body.data;
}

/**
 * Storage used and the quota for every mailbox the caller can see — one, for a
 * signed-in session (the API scopes the list to the session's own mailbox).
 */
export async function fetchMailboxStorage(): Promise<MailboxStorage[]> {
	const response = await apiFetch("/api/mailboxes");
	if (!response.ok) throw new Error("Unable to load mailbox storage");
	const body = (await response.json()) as {
		data?: Array<{ id: string; used_bytes?: number; quota_bytes?: number }>;
	};
	return (body.data ?? []).map((mailbox) => ({
		mailboxId: mailbox.id,
		usedBytes: mailbox.used_bytes ?? 0,
		quotaBytes: mailbox.quota_bytes ?? 0,
	}));
}

/**
 * The settings another mail app connects with, to send and, when the server
 * offers them, to read over IMAP or POP3. The host, port and TLS mode come from
 * the server's own configuration, so a self-hosted instance never shows a
 * hard-coded port.
 */
export async function fetchClientConnection(): Promise<ClientConnection> {
	const response = await apiFetch("/api/settings/clients");
	if (!response.ok) throw new Error("Unable to load the connection settings");
	const body = (await response.json()) as {
		data?: {
			smtp_host?: string;
			smtp_port?: number;
			smtp_security?: string;
			username?: string | null;
			imap_supported?: boolean;
			imap_host?: string;
			imap_port?: number;
			imap_security?: string;
			pop3_supported?: boolean;
			pop3_host?: string;
			pop3_port?: number;
			pop3_security?: string;
		};
	};
	if (!body.data?.smtp_host)
		throw new Error("Unable to load the connection settings");
	return {
		smtpHost: body.data.smtp_host,
		smtpPort: body.data.smtp_port ?? 587,
		smtpSecurity: body.data.smtp_security === "starttls" ? "starttls" : "none",
		username: body.data.username ?? null,
		imapSupported: body.data.imap_supported ?? false,
		imapHost: body.data.imap_host ?? "",
		imapPort: body.data.imap_port ?? 993,
		imapSecurity: body.data.imap_security === "tls" ? "tls" : "none",
		pop3Supported: body.data.pop3_supported ?? false,
		pop3Host: body.data.pop3_host ?? "",
		pop3Port: body.data.pop3_port ?? 995,
		pop3Security: body.data.pop3_security === "tls" ? "tls" : "none",
	};
}

/**
 * Turns the mailbox's auto-forward address on or off. Resolves with the address
 * the API stored, which is null when forwarding was turned off.
 */
export async function updateMailboxForwarding(
	address: string,
	forwardTo: string | null,
): Promise<string | null> {
	const response = await apiFetch(
		"/api/mailboxes/" + encodeURIComponent(address),
		{
			method: "PATCH",
			headers: JSON_HEADERS,
			body: JSON.stringify({ forward_to: forwardTo }),
		},
	);
	if (!response.ok) throw new Error("Unable to save the forwarding address");
	const body = (await response.json()) as {
		data?: { forward_to?: string | null };
	};
	return body.data?.forward_to ?? null;
}

type ApiDraftAttachment = {
	index: number;
	filename: string | null;
	content_type: string | null;
	size_bytes: number;
	content_id?: string | null;
	inline?: boolean;
};

type ApiDraft = {
	id: string;
	mailbox_id: string | null;
	from: string;
	to: string;
	cc: string;
	bcc: string;
	subject: string;
	text: string;
	html: string;
	in_reply_to: string | null;
	references_header: string | null;
	thread_id: string | null;
	attachments: ApiDraftAttachment[];
	updated_at: string;
};

export type DraftInput = {
	mailbox_id?: string | null;
	from: string;
	to?: string;
	cc?: string;
	bcc?: string;
	subject?: string;
	text?: string;
	html?: string;
	in_reply_to?: string | null;
	references_header?: string | null;
	thread_id?: string | null;
};

export async function saveDraft(
	input: DraftInput,
	draftId?: string | null,
): Promise<string> {
	const response = await apiFetch(
		draftId ? "/api/drafts/" + draftId : "/api/drafts",
		{
			method: draftId ? "PATCH" : "POST",
			headers: JSON_HEADERS,
			body: JSON.stringify(input),
		},
	);
	if (!response.ok) throw new Error("Unable to save draft");
	const body = (await response.json()) as { data?: { id?: string } };
	if (!body.data?.id) throw new Error("Unable to save draft");
	return body.data.id;
}

export async function loadDraft(id: string): Promise<ApiDraft> {
	const response = await apiFetch("/api/drafts/" + id);
	if (!response.ok) throw new Error("Unable to load draft");
	const body = (await response.json()) as { data?: ApiDraft };
	if (!body.data) throw new Error("Unable to load draft");
	return body.data;
}

export async function deleteDraft(id: string): Promise<void> {
	await apiFetch("/api/drafts/" + id, { method: "DELETE" });
}

export async function uploadDraftAttachments(
	id: string,
	files: File[],
): Promise<ApiDraftAttachment[]> {
	const form = new FormData();
	for (const file of files) form.append("attachments", file);
	const response = await apiFetch("/api/drafts/" + id + "/attachments", {
		method: "POST",
		body: form,
	});
	if (!response.ok) throw new Error("Unable to attach the files");
	const body = (await response.json()) as { data?: ApiDraftAttachment[] };
	return body.data ?? [];
}

/** Stores media the body shows, each under the cid: name the HTML uses. */
export async function uploadDraftInlineMedia(
	id: string,
	media: Array<{ cid: string; file: File }>,
): Promise<ApiDraftAttachment[]> {
	const form = new FormData();
	for (const item of media) form.append(`inline.${item.cid}`, item.file);
	const response = await apiFetch("/api/drafts/" + id + "/attachments", {
		method: "POST",
		body: form,
	});
	if (!response.ok) throw new Error("Unable to add the media");
	const body = (await response.json()) as { data?: ApiDraftAttachment[] };
	return body.data ?? [];
}

export async function removeDraftAttachment(
	id: string,
	attachmentId: string,
): Promise<ApiDraftAttachment[]> {
	const response = await apiFetch(
		"/api/drafts/" + id + "/attachments/" + attachmentId,
		{ method: "DELETE" },
	);
	if (!response.ok) throw new Error("Unable to remove the attachment");
	const body = (await response.json()) as { data?: ApiDraftAttachment[] };
	return body.data ?? [];
}
