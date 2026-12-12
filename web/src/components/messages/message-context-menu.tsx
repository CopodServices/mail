import { ContextMenu } from "@kobalte/core/context-menu";
import { useNavigate } from "@solidjs/router";
import {
	ChevronRight,
	Clock,
	ExternalLink,
	Folder,
	Forward,
	Mail,
	MailOpen,
	Reply,
	ReplyAll,
	SquareArrowOutUpRight,
	Star,
	Trash2,
} from "lucide-solid";
import { createSignal, For, type JSX, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { useCompose } from "@/components/compose/compose-context";
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { MessageSnoozeDialog } from "@/components/message-actions/message-snooze-dialog";
import {
	createForwardDraft,
	createReplyDraft,
	getMoveMessageActions,
	getReplyRecipients,
	getReplyThreading,
	hasAdditionalRecipients,
} from "@/components/message-actions/utils";
import {
	menuContentClass,
	menuItemClass,
	menuLabelClass,
} from "@/components/messages/bulk-message-toolbar";
import {
	fetchMessageDetail,
	getOwnAddressForMessage,
} from "@/components/messages/message-detail/utils";
import { useMailboxFolders } from "@/components/messages/use-mailbox-folders";
import type { Message } from "@/hooks/types";
import { deleteDraft } from "@/lib/api/endpoints";
import type { BulkMessageAction } from "@/lib/api/types";
import {
	getPermanentDeleteConfirmText,
	supportsPermanentDelete,
} from "@/lib/messages/permanent-delete-utils";
import { aboutMessages, showToast } from "@/lib/toast";
import {
	isMessageSnoozed,
	unsnoozeMessage,
} from "./message-list-row-actions-utils";

export type MessageContextMenuProps = {
	message: Message;
	href: string;
	/** The folder the list shows. */
	folder: string;
	/** How many rows the action covers when this row is part of a selection. */
	selectionCount: number;
	/** Runs an action on this row, or on the whole selection it belongs to. */
	onAction: (action: BulkMessageAction, folderId?: string) => Promise<void>;
	onToggleStar: () => void;
	children: JSX.Element;
};

/** The right-click (or long-press) menu of one row in a message list. */
export function MessageContextMenu(props: MessageContextMenuProps) {
	const [snoozeOpen, setSnoozeOpen] = createSignal(false);
	return (
		<>
			<ContextMenu>
				{/* Contents: the row keeps its own place in the list layout. */}
				<ContextMenu.Trigger as="div" class="contents">
					{props.children}
				</ContextMenu.Trigger>
				<ContextMenu.Portal>
					<ContextMenu.Content class={menuContentClass}>
						<MenuItems {...props} onSnooze={() => setSnoozeOpen(true)} />
					</ContextMenu.Content>
				</ContextMenu.Portal>
			</ContextMenu>
			<Show when={snoozeOpen()}>
				<MessageSnoozeDialog
					messageId={props.message.id}
					open={snoozeOpen()}
					onOpenChange={setSnoozeOpen}
				/>
			</Show>
		</>
	);
}

/** Mounted only while the menu is open, so folders are not fetched per row. */
function MenuItems(props: MessageContextMenuProps & { onSnooze: () => void }) {
	const { t } = useLanguage();
	const navigate = useNavigate();
	const compose = useCompose();
	const mailbox = useSelectedMailbox();
	const folders = useMailboxFolders(() => props.message.mailboxId ?? undefined);

	const messageMailbox = () =>
		mailbox.mailboxes.find((item) => item.id === props.message.mailboxId) ??
		mailbox.selectedMailbox;
	const ownAddresses = () => {
		const current = messageMailbox();
		if (!current) return [];
		return current.senderAddresses?.length
			? current.senderAddresses
			: [`${current.localPart}@${current.hostname}`];
	};
	const single = () => props.selectionCount <= 1;
	const drafts = () => props.folder === "drafts";
	const canDeleteForever = () => supportsPermanentDelete(props.folder);
	const snoozable = () =>
		(props.folder === "inbox" || props.folder === "snoozed") &&
		props.message.direction === "inbound";

	const report = () => showToast("actions.error.update");
	const act = (action: BulkMessageAction, folderId?: string) =>
		void props.onAction(action, folderId).catch(report);

	async function answer(mode: "reply" | "replyAll" | "forward") {
		const listed = props.message;
		const own = ownAddresses();
		const ownAddress = own.length
			? getOwnAddressForMessage(listed, own)
			: undefined;
		const open = compose.openDraftComposer;
		try {
			// The list holds headers only; the quote needs the body.
			const detail = await fetchMessageDetail(listed.id);
			const message = detail.message ?? listed;
			const bodyText = detail.body?.textBody ?? null;
			const bodyHtml = detail.body?.htmlBody ?? null;
			const draftId =
				mode === "forward"
					? await createForwardDraft({
							mailboxId: message.mailboxId,
							ownAddress,
							message,
							bodyText,
							bodyHtml,
						})
					: await createReplyDraft({
							mailboxId: message.mailboxId,
							senderAddress: message.fromAddr,
							ownAddress,
							subject: message.subject,
							bodyText,
							bodyHtml,
							sentAt: message.createdAt,
							recipients: getReplyRecipients(message, own, mode),
							threading: getReplyThreading(message),
						});
			open(draftId);
		} catch {
			showToast(
				mode === "forward" ? "message.error.forward" : "message.error.reply",
			);
		}
	}

	function remove() {
		if (
			canDeleteForever() &&
			!window.confirm(
				getPermanentDeleteConfirmText(props.selectionCount || 1, t),
			)
		)
			return;
		act(canDeleteForever() ? "delete" : "trash");
	}

	async function discardDraft() {
		try {
			await deleteDraft(props.message.id);
			showToast("toast.deleted", aboutMessages([props.message.id]));
			window.dispatchEvent(new Event("copod:messages-changed"));
		} catch {
			report();
		}
	}

	const item = (
		label: string,
		icon: (p: { class?: string }) => JSX.Element,
		onSelect: () => void,
		danger = false,
	) => (
		<ContextMenu.Item
			class={`${menuItemClass} ${danger ? "text-red-600" : ""}`}
			onSelect={onSelect}
		>
			<Dynamic component={icon} class="h-4 w-4 shrink-0" />
			{label}
		</ContextMenu.Item>
	);
	const separator = () => (
		<ContextMenu.Separator class="my-1 border-t border-neutral-100" />
	);

	return (
		<>
			<Show when={!single()}>
				<div class={menuLabelClass}>
					{t("contextMenu.selected", { count: props.selectionCount })}
				</div>
			</Show>
			<Show when={single()}>
				{item(t("contextMenu.open"), ExternalLink, () => navigate(props.href))}
				{item(t("contextMenu.openNewTab"), SquareArrowOutUpRight, () => {
					window.open(props.href, "_blank", "noopener");
				})}
			</Show>
			<Show when={drafts()}>
				{separator()}
				{item(
					t("compose.deleteDraft"),
					Trash2,
					() => void discardDraft(),
					true,
				)}
			</Show>
			<Show when={!drafts()}>
				<Show when={single()}>
					{separator()}
					{item(t("message.reply"), Reply, () => void answer("reply"))}
					<Show when={hasAdditionalRecipients(props.message, ownAddresses())}>
						{item(
							t("message.replyAll"),
							ReplyAll,
							() => void answer("replyAll"),
						)}
					</Show>
					{item(t("message.forward"), Forward, () => void answer("forward"))}
				</Show>
				{separator()}
				<For
					each={getMoveMessageActions(
						props.folder,
						props.message.direction,
					).filter((entry) => entry.action !== "trash")}
				>
					{(entry) =>
						// The shared list names folders; a menu command wants the verb.
						item(
							t(entry.action === "archive" ? "common.archive" : entry.labelKey),
							entry.icon,
							() => act(entry.action),
						)
					}
				</For>
				{item(
					canDeleteForever()
						? t("common.deleteForever")
						: t("actions.moveToTrash"),
					Trash2,
					remove,
					true,
				)}
				{separator()}
				<Show when={!single() || !props.message.read}>
					{item(t("common.markRead"), MailOpen, () => act("read"))}
				</Show>
				<Show when={!single() || props.message.read}>
					{item(t("common.markUnread"), Mail, () => act("unread"))}
				</Show>
				<Show when={single()}>
					{item(
						props.message.starred
							? t("contextMenu.unstar")
							: t("contextMenu.star"),
						Star,
						props.onToggleStar,
					)}
					<Show when={snoozable()}>
						{isMessageSnoozed(props.message.snoozedUntil)
							? item(t("common.unsnooze"), Clock, () => {
									void unsnoozeMessage(props.message.id).catch(report);
								})
							: item(t("common.snooze"), Clock, props.onSnooze)}
					</Show>
				</Show>
				<Show when={folders().length > 0}>
					<ContextMenu.Sub>
						<ContextMenu.SubTrigger class={menuItemClass}>
							<Folder class="h-4 w-4 shrink-0" />
							{t("contextMenu.moveTo")}
							<ChevronRight class="ml-auto h-4 w-4" />
						</ContextMenu.SubTrigger>
						<ContextMenu.Portal>
							<ContextMenu.SubContent class={menuContentClass}>
								<For each={folders()}>
									{(folder) => (
										<ContextMenu.Item
											class={menuItemClass}
											onSelect={() => act("folder", folder.id)}
										>
											<Folder
												class="h-4 w-4 shrink-0"
												style={{ color: folder.color }}
											/>
											{folder.name}
										</ContextMenu.Item>
									)}
								</For>
							</ContextMenu.SubContent>
						</ContextMenu.Portal>
					</ContextMenu.Sub>
				</Show>
			</Show>
		</>
	);
}
