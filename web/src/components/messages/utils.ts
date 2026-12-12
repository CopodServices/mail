import type { MailboxOption } from "@/components/mailbox-provider";
import type { Message } from "@/hooks/types";
import { dropMessagesFromLists, markMessagesReadInCaches } from "@/hooks/utils";
import { apiFetch } from "@/lib/api/client";
import { bulkMessageAction } from "@/lib/api/endpoints";
import type {
	BulkMessageAction,
	EmptyFolderResponse,
	PermanentDeleteFolder,
} from "@/lib/api/types";
import {
	getEmailDisplayName,
	splitEmailAddressList,
} from "@/lib/email/address";
import type { TranslationKey } from "@/lib/i18n/types";
import { defaultTranslator, type Translator } from "@/lib/i18n/utils";
import { collapseMessageRows } from "@/lib/motion";
import {
	formatUserDate,
	getUserTimeZone,
	zonedDateFields,
} from "@/lib/time/utils";
import type {
	EmailPageTitleInput,
	MessageFolderConfig,
	PageRange,
} from "./types";

export function getMessageParty(
	message: Message,
	folder: MessageFolderConfig["folder"],
	currentAccountName?: string,
	t: Translator = defaultTranslator,
) {
	// A draft shows who it is going to, exactly like Sent and Scheduled.
	if (folder === "drafts" || folder === "sent" || folder === "scheduled")
		return formatRecipientSummary(message.toAddr, message.toContactName, t);
	if (message.direction === "outbound" && currentAccountName)
		return currentAccountName;
	return (
		message.fromContactName ??
		(message.fromAddr
			? getEmailDisplayName(message.fromAddr)
			: t("list.unknownSender"))
	);
}

/** "Maya Chen, +2" for a multi-recipient message, or just the one name. */
function formatRecipientSummary(
	toAddr: string,
	firstContactName?: string | null,
	t: Translator = defaultTranslator,
): string {
	const entries = splitEmailAddressList(toAddr);
	if (entries.length === 0) return t("list.noRecipient");
	const first = firstContactName ?? getEmailDisplayName(entries[0]);
	return entries.length > 1 ? `${first}, +${entries.length - 1}` : first;
}

export function getMessagePartyClassName(
	message: Message,
	folder: MessageFolderConfig["folder"],
) {
	if (folder === "drafts") return "truncate font-medium text-red-600";

	const unread = isMessageListRowUnread(message);
	return `truncate ${unread ? "font-bold text-neutral-900" : "text-neutral-800"}`;
}

/** A grouped row is read only after every message represented by it is read. */
export function isMessageListRowUnread(message: Message): boolean {
	if (message.threadMessageIds) return (message.threadUnread ?? 0) > 0;
	return message.direction === "inbound" && !message.read;
}

/**
 * The label for a delivery the client can still act on. A queued, sending or
 * failed copy says so; a delivered one needs no label.
 */
export function getSendStateKey(state?: string | null): TranslationKey | null {
	switch (state) {
		case "queued":
			return "list.sendQueued";
		case "sending":
			return "list.sendSending";
		case "failed":
			return "list.sendFailed";
		default:
			return null;
	}
}

export function getMessagePreview(
	message: Message,
	folder: MessageFolderConfig["folder"],
	t: Translator = defaultTranslator,
) {
	if (folder === "drafts")
		return message.snippet || message.toAddr || t("list.noContent");
	return message.snippet || t("thread.noPreview");
}

export function formatMessageListTimestamp(createdAt: string): string {
	const zone = getUserTimeZone();
	const date = zonedDateFields(new Date(createdAt), zone);
	const today = zonedDateFields(new Date(), zone);
	if (date.toISOString().slice(0, 10) === today.toISOString().slice(0, 10))
		return formatUserDate(createdAt, { hour: "2-digit", minute: "2-digit" });
	if (date.getUTCFullYear() === today.getUTCFullYear())
		return formatUserDate(createdAt, { month: "short", day: "2-digit" });
	return formatUserDate(createdAt, {
		month: "short",
		day: "2-digit",
		year: "numeric",
	});
}

export function getPageRange(
	pageIndex: number,
	limit: number,
	count: number,
	total: number,
): PageRange {
	if (total === 0 || count === 0) return { start: 0, end: 0, total };

	const start = pageIndex * limit + 1;
	return {
		start,
		end: Math.min(start + count - 1, total),
		total,
	};
}

export function getMailboxAddress(
	mailbox: Pick<MailboxOption, "localPart" | "hostname"> | null | undefined,
): string | null {
	if (!mailbox) return null;
	return `${mailbox.localPart}@${mailbox.hostname}`;
}

function getEmailPageTitleCount(total: number, unread: number): number {
	return unread > 0 ? unread : total;
}

export function formatEmailPageTitle({
	location,
	total,
	unread,
	emailAddress,
	inbox = location === "Inbox",
}: EmailPageTitleInput): string {
	if (inbox) return unread > 0 ? `${location} (${unread})` : location;
	const count = getEmailPageTitleCount(total, unread);
	const suffix = emailAddress ? ` - ${emailAddress}` : "";
	return `${location} (${count})${suffix}`;
}

export async function runBulkMessageAction(
	messageIds: string[],
	action: string,
	notify = true,
	folderId?: string,
) {
	await bulkMessageAction(
		messageIds,
		action as BulkMessageAction,
		folderId ?? null,
	).catch(() => {
		throw new Error(defaultTranslator("error.updateSelected"));
	});
	if (action === "read" || action === "unread")
		markMessagesReadInCaches(messageIds, action === "read");
	else {
		await collapseMessageRows(messageIds);
		dropMessagesFromLists(messageIds);
	}
	if (notify) window.dispatchEvent(new Event("copod:messages-changed"));
}

/**
 * Empty a mailbox's Trash or Spam. The API deletes in batches and reports what is
 * left, so keep calling until nothing remains (or a call stops making progress).
 */
export async function emptyMessageFolder(
	mailboxId: string,
	folder: PermanentDeleteFolder,
): Promise<number> {
	let deletedTotal = 0;
	for (;;) {
		const response = await apiFetch("/api/messages/empty", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ mailbox_id: mailboxId, folder }),
		});
		const payload = (await response.json().catch(() => ({}))) as {
			data?: EmptyFolderResponse;
			error?: string;
		};
		const data = payload.data ?? {};
		if (!response.ok)
			throw new Error(data.error ?? defaultTranslator("error.emptyFolder"));
		deletedTotal += data.deleted ?? 0;
		if (!data.remaining || !data.deleted) break;
	}
	window.dispatchEvent(new Event("copod:messages-changed"));
	return deletedTotal;
}
