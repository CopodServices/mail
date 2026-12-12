import { DropdownMenu } from "@kobalte/core/dropdown-menu";
import { useNavigate } from "@solidjs/router";
import clsx from "clsx";
import {
	Archive,
	BellOff,
	Clock,
	FileCode2,
	Folder,
	FolderInput,
	Forward,
	Mail,
	MailOpen,
	MoreVertical,
	Reply,
	ReplyAll,
	ShieldAlert,
	Trash2,
} from "lucide-solid";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	on,
	onCleanup,
	Show,
} from "solid-js";
import { Dynamic } from "solid-js/web";
import { useCompose } from "@/components/compose/compose-context";
import { useLanguage } from "@/components/language-provider";
import {
	menuContentClass,
	menuItemClass,
	menuLabelClass,
} from "@/components/messages/bulk-message-toolbar";
import { useMessageListVisibility } from "@/components/messages/message-list-visibility";
import { MessageSourceDialog } from "@/components/messages/message-source-dialog";
import { useMailboxFolders } from "@/components/messages/use-mailbox-folders";
import { useHotkeys, useShortcuts } from "@/components/shortcuts";
import { useIsMobile } from "@/components/sidebar-mobile-utils";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { useDismiss } from "@/hooks/use-dismiss";
import type { BulkMessageAction } from "@/lib/api/types";
import {
	getPermanentDeleteConfirmText,
	supportsPermanentDelete,
} from "@/lib/messages/permanent-delete-utils";
import { toastAction } from "@/lib/toast";
import { MessageSnoozeDialog } from "./message-snooze-dialog";
import type { MessageActionsProps, ReplyMode } from "./types";
import {
	confirmTrashWithoutUnsubscribe,
	createForwardDraft,
	createReplyDraft,
	getMoveMessageActions,
	getReplyRecipients,
	getReplyThreading,
	hasAdditionalRecipients,
	openUnsubscribeUrl,
	runSingleMessageAction,
} from "./utils";

export function MessageActions(props: MessageActionsProps) {
	const { t } = useLanguage();
	const navigate = useNavigate();
	const isMobile = useIsMobile();
	const list = useMessageListVisibility();
	const folders = useMailboxFolders(() => props.mailboxId ?? undefined);
	// The reading pane can be narrow on a wide screen (resized list, sidebar), so
	// the toolbar collapses on its own width too, not only on the viewport's.
	const [narrow, setNarrow] = createSignal(false);
	const compact = () => isMobile() || narrow();
	const observeWidth = (element: HTMLDivElement) => {
		const observer = new ResizeObserver(([entry]) =>
			setNarrow(entry.contentRect.width < FULL_TOOLBAR_WIDTH),
		);
		observer.observe(element);
		onCleanup(() => observer.disconnect());
	};
	const compose = useCompose();
	const shortcutsCtx = useShortcuts();
	const shortcutsEnabled = () => shortcutsCtx.shortcutsEnabled;
	const ownAddresses = () => props.ownAddresses ?? [];
	const refresh = () =>
		window.dispatchEvent(new Event("copod:messages-changed"));
	const [pendingAction, setPendingAction] = createSignal<
		BulkMessageAction | "unsubscribe" | ReplyMode | "forward" | null
	>(null);
	const [error, setError] = createSignal<string | null>(null);
	const [moreOpen, setMoreOpen] = createSignal(false);
	let moreMenu: HTMLDivElement | undefined;
	useDismiss(
		moreOpen,
		() => setMoreOpen(false),
		() => moreMenu,
	);
	const [sourceOpen, setSourceOpen] = createSignal(false);
	const [snoozeOpen, setSnoozeOpen] = createSignal(false);

	// Opening a message marks it read; this remembers it being marked back.
	const [unread, setUnread] = createSignal(false);
	// The message stays on screen after an action, so the toolbar follows it to
	// the folder it was moved to.
	const [movedTo, setMovedTo] = createSignal<string | null>(null);
	const folder = () => movedTo() ?? props.folder;
	createEffect(
		on(
			() => props.messageId,
			() => {
				setUnread(false);
				setMovedTo(null);
			},
			{ defer: true },
		),
	);

	async function runAction(action: BulkMessageAction, folderId?: string) {
		setMoreOpen(false);
		setPendingAction(action);
		setError(null);
		try {
			await runSingleMessageAction(props.messageId, action, folderId);
			if (action === "read" || action === "unread")
				setUnread(action === "unread");
			else
				setMovedTo(
					action === "folder"
						? (folderId ?? null)
						: action === "archive"
							? "archived"
							: action,
				);
			toastAction(action, [props.messageId]);
			refresh();
		} catch {
			setError(t("actions.error.update"));
		} finally {
			setPendingAction(null);
		}
	}

	// In Trash and Spam the delete button removes the message for good instead of
	// being a no-op, after the user confirms.
	const canDeleteForever = () => supportsPermanentDelete(folder());
	async function deleteForever() {
		if (!window.confirm(getPermanentDeleteConfirmText(1, t))) return;
		setMoreOpen(false);
		setPendingAction("delete");
		setError(null);
		try {
			await runSingleMessageAction(props.messageId, "delete");
			toastAction("delete", [props.messageId]);
			// Nothing is left to show.
			navigate(list.backHref);
			refresh();
		} catch {
			setError(t("actions.error.delete"));
			setPendingAction(null);
		}
	}
	const onTrashClick = () =>
		canDeleteForever() ? void deleteForever() : void runAction("trash");
	const trashLabel = () =>
		canDeleteForever() ? t("common.deleteForever") : t("actions.moveToTrash");

	const replyable = createMemo(
		() =>
			props.message ?? {
				direction: props.direction,
				fromAddr: props.senderAddress,
				toAddr: "",
				ccAddr: null,
				providerMessageId: null,
				references: null,
				threadId: null,
			},
	);
	const canReplyAll = () =>
		hasAdditionalRecipients(replyable(), ownAddresses());

	async function handleReply(mode: ReplyMode) {
		setPendingAction(mode);
		setError(null);
		try {
			const draftId = await createReplyDraft({
				mailboxId: props.mailboxId,
				senderAddress: props.senderAddress,
				ownAddress: props.ownAddress,
				subject: props.subject,
				bodyText: props.bodyText,
				bodyHtml: props.bodyHtml,
				sentAt: props.messageMeta?.createdAt,
				recipients: getReplyRecipients(replyable(), ownAddresses(), mode),
				threading: getReplyThreading(replyable()),
			});
			compose.openDraftComposer(draftId);
		} catch (replyError) {
			setError(
				replyError instanceof Error
					? replyError.message
					: t("message.error.reply"),
			);
		} finally {
			setPendingAction(null);
		}
	}

	const shortcuts = createMemo(() => [
		{
			key: "e",
			label: t("shortcut.archiveMessage"),
			category: "Actions" as const,
			action: () => {
				if (folder() !== "archived") void runAction("archive");
			},
		},
		{
			key: "y",
			label: t("shortcut.archiveMessage"),
			category: "Actions" as const,
			action: () => {
				if (folder() !== "archived") void runAction("archive");
			},
		},
		{
			key: "#",
			label: t("shortcut.moveToTrash"),
			category: "Actions" as const,
			action: () => {
				if (folder() !== "trash") void runAction("trash");
			},
		},
		{
			key: "r",
			label: t("shortcut.replyToMessage"),
			category: "Composing" as const,
			action: () => void handleReply("reply"),
		},
		{
			key: "!",
			label: t("shortcut.reportSpam"),
			category: "Actions" as const,
			action: () => {
				if (folder() !== "spam" && props.direction === "inbound")
					void runAction("spam");
			},
		},
		{
			key: "u",
			label: t("shortcut.backToList"),
			category: "Navigation" as const,
			action: () => navigate(-1),
		},
	]);

	useHotkeys(shortcuts, { enabled: shortcutsEnabled });

	async function onUnsubscribe() {
		setMoreOpen(false);
		setError(null);
		if (props.unsubscribeUrl) {
			openUnsubscribeUrl(props.unsubscribeUrl);
			return;
		}

		if (!confirmTrashWithoutUnsubscribe()) return;
		setPendingAction("unsubscribe");
		await runAction("trash");
		setPendingAction(null);
	}

	async function handleForward() {
		if (!props.message || !props.messageMeta) return;
		setPendingAction("forward");
		setError(null);
		try {
			const draftId = await createForwardDraft({
				mailboxId: props.mailboxId,
				ownAddress: props.ownAddress,
				message: { ...props.message, ...props.messageMeta },
				bodyText: props.bodyText,
				bodyHtml: props.bodyHtml,
			});
			compose.openDraftComposer(draftId);
		} catch (forwardError) {
			setError(
				forwardError instanceof Error
					? forwardError.message
					: t("message.error.forward"),
			);
		} finally {
			setPendingAction(null);
		}
	}
	const disabled = () => pendingAction() !== null;
	const moveActions = () => getMoveMessageActions(folder(), props.direction);
	const menuItem =
		"flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-neutral-700 hover:bg-neutral-100 disabled:text-neutral-400";
	const canForward = () => !!props.message && !!props.messageMeta;
	const canSnooze = () =>
		props.direction === "inbound" &&
		(folder() === "inbox" || folder() === "snoozed");
	const divider = <span class="mx-1 inline-block h-5 w-px bg-gray-200" />;
	const readLabel = () =>
		unread() ? t("common.markRead") : t("common.markUnread");
	const readToggle = () => (
		<Tooltip label={readLabel()}>
			<Button
				type="button"
				variant="ghost"
				size="roundedSM"
				aria-label={readLabel()}
				disabled={disabled()}
				onClick={() => runAction(unread() ? "read" : "unread")}
			>
				<Show when={unread()} fallback={<Mail size={iconSize} />}>
					<MailOpen size={iconSize} />
				</Show>
			</Button>
		</Tooltip>
	);

	return (
		<div
			ref={observeWidth}
			class="relative flex items-center gap-1 text-neutral-600 flex-1 min-w-0"
		>
			<Show when={error()}>
				<span class="text-xs text-red-600">{error()}</span>
			</Show>

			<Show
				when={!compact()}
				fallback={
					<>
						<Button
							type="button"
							variant="ghost"
							size="roundedSM"
							aria-label={t("message.reply")}
							disabled={disabled()}
							onClick={() => handleReply("reply")}
						>
							<Reply size={iconSize} />
						</Button>
						<Button
							variant="ghost"
							size="roundedSM"
							aria-label={trashLabel()}
							disabled={disabled()}
							onClick={onTrashClick}
						>
							<Trash2 size={iconSize} />
						</Button>
						<Button
							variant="ghost"
							size="roundedSM"
							aria-label={t("common.reportSpam")}
							disabled={
								disabled() ||
								folder() === "spam" ||
								props.direction !== "inbound"
							}
							onClick={() => runAction("spam")}
						>
							<ShieldAlert size={iconSize} />
						</Button>
						{readToggle()}
					</>
				}
			>
				<Tooltip
					label={
						shortcutsEnabled() ? t("actions.archiveHint") : t("common.archive")
					}
				>
					<Button
						variant="ghost"
						size="roundedSM"
						aria-label={
							shortcutsEnabled()
								? t("actions.archiveHint")
								: t("common.archive")
						}
						disabled={disabled() || folder() === "archived"}
						onClick={() => runAction("archive")}
					>
						<Archive size={iconSize} />
					</Button>
				</Tooltip>
				<Tooltip
					label={
						shortcutsEnabled()
							? t("actions.reportSpamHint")
							: t("common.reportSpam")
					}
				>
					<Button
						variant="ghost"
						size="roundedSM"
						aria-label={
							shortcutsEnabled()
								? t("actions.reportSpamHint")
								: t("common.reportSpam")
						}
						disabled={
							disabled() || folder() === "spam" || props.direction !== "inbound"
						}
						onClick={() => runAction("spam")}
					>
						<ShieldAlert size={iconSize} />
					</Button>
				</Tooltip>
				<Tooltip
					label={
						canDeleteForever()
							? t("common.deleteForever")
							: shortcutsEnabled()
								? t("actions.deleteHint")
								: t("common.delete")
					}
				>
					<Button
						variant="ghost"
						size="roundedSM"
						aria-label={
							canDeleteForever()
								? trashLabel()
								: shortcutsEnabled()
									? t("actions.moveToTrashHint")
									: t("actions.moveToTrash")
						}
						disabled={disabled()}
						onClick={onTrashClick}
						class={
							canDeleteForever() ? "text-red-600 hover:text-red-700" : undefined
						}
					>
						<Trash2 size={iconSize} />
					</Button>
				</Tooltip>
				{divider}

				{readToggle()}
				<Show when={canSnooze()}>
					<Tooltip label={t("common.snooze")}>
						<Button
							type="button"
							variant="ghost"
							size="roundedSM"
							aria-label={t("common.snooze")}
							disabled={disabled()}
							onClick={() => setSnoozeOpen(true)}
						>
							<Clock size={iconSize} />
						</Button>
					</Tooltip>
				</Show>
				<DropdownMenu placement="bottom-start" gutter={4}>
					<Tooltip label={t("common.moveTo")}>
						<DropdownMenu.Trigger
							as={Button}
							variant="ghost"
							size="roundedSM"
							aria-label={t("common.moveTo")}
							disabled={disabled()}
						>
							<FolderInput size={iconSize} />
						</DropdownMenu.Trigger>
					</Tooltip>
					<DropdownMenu.Portal>
						<DropdownMenu.Content class={menuContentClass}>
							<For each={moveActions()}>
								{(item) => (
									<DropdownMenu.Item
										class={menuItemClass}
										onSelect={() => void runAction(item.action)}
									>
										<Dynamic component={item.icon} size={16} />
										{t(item.labelKey)}
									</DropdownMenu.Item>
								)}
							</For>
							<Show when={folders().length > 0}>
								<DropdownMenu.Separator class="my-1 h-px bg-neutral-100" />
								<div class={menuLabelClass}>{t("navigation.folders")}</div>
								<For each={folders()}>
									{(item) => (
										<DropdownMenu.Item
											class={menuItemClass}
											onSelect={() => void runAction("folder", item.id)}
										>
											<Folder size={16} />
											<span class="truncate">{item.name}</span>
										</DropdownMenu.Item>
									)}
								</For>
							</Show>
						</DropdownMenu.Content>
					</DropdownMenu.Portal>
				</DropdownMenu>
				{divider}
				<Tooltip
					label={
						shortcutsEnabled() ? t("actions.replyHint") : t("message.reply")
					}
				>
					<Button
						type="button"
						variant="ghost"
						size="roundedSM"
						aria-label={
							shortcutsEnabled() ? t("actions.replyHint") : t("message.reply")
						}
						disabled={disabled()}
						onClick={() => handleReply("reply")}
					>
						<Reply size={iconSize} />
					</Button>
				</Tooltip>
				<Show when={canReplyAll()}>
					<Tooltip label={t("message.replyAll")}>
						<Button
							type="button"
							variant="ghost"
							size="roundedSM"
							aria-label={t("message.replyAll")}
							disabled={disabled()}
							onClick={() => handleReply("replyAll")}
						>
							<ReplyAll size={iconSize} />
						</Button>
					</Tooltip>
				</Show>
				<Show when={canForward()}>
					<Tooltip label={t("message.forward")}>
						<Button
							type="button"
							variant="ghost"
							size="roundedSM"
							aria-label={t("message.forward")}
							disabled={disabled()}
							onClick={() => void handleForward()}
						>
							<Forward size={iconSize} />
						</Button>
					</Tooltip>
				</Show>
			</Show>
			<div class={compact() ? undefined : "relative"} ref={moreMenu}>
				<Tooltip label={t("common.moreActions")}>
					<Button
						type="button"
						variant="ghost"
						size="roundedSM"
						aria-label={t("common.moreActions")}
						aria-expanded={moreOpen()}
						disabled={disabled()}
						onClick={() => setMoreOpen((open) => !open)}
					>
						<MoreVertical size={iconSize} />
					</Button>
				</Tooltip>

				<Show when={moreOpen()}>
					<div
						class={clsx(
							"menu-enter absolute top-8 z-20 w-54 max-h-[70vh] overflow-y-auto rounded-xl border border-neutral-200 bg-white p-2 shadow-lg",
							compact() ? "left-0" : "right-0",
						)}
					>
						<Show when={compact()}>
							<button
								type="button"
								class={menuItem}
								disabled={folder() === "archived"}
								onClick={() => void runAction("archive")}
							>
								<Archive class="h-4 w-4" />
								{t("common.archive")}
							</button>
							<Show when={canReplyAll()}>
								<button
									type="button"
									class={menuItem}
									onClick={() => {
										setMoreOpen(false);
										void handleReply("replyAll");
									}}
								>
									<ReplyAll class="h-4 w-4" />
									{t("message.replyAll")}
								</button>
							</Show>
							<Show when={canForward()}>
								<button
									type="button"
									class={menuItem}
									onClick={() => {
										setMoreOpen(false);
										void handleForward();
									}}
								>
									<Forward class="h-4 w-4" />
									{t("message.forward")}
								</button>
							</Show>
							<hr class="my-1 border-neutral-100" />
						</Show>
						<Show when={compact() && canSnooze()}>
							<button
								type="button"
								class={menuItem}
								onClick={() => {
									setMoreOpen(false);
									setSnoozeOpen(true);
								}}
							>
								<Clock class="h-4 w-4" />
								{t("common.snooze")}
							</button>
						</Show>
						<Show when={props.direction === "inbound"}>
							<button
								type="button"
								class={`${menuItem} disabled:cursor-not-allowed`}
								disabled={!props.unsubscribeUrl && folder() === "trash"}
								onClick={() => void onUnsubscribe()}
							>
								<BellOff class="h-4 w-4 shrink-0" />
								{t("actions.unsubscribe")}
							</button>
							<hr class="my-1 border-neutral-100" />
						</Show>
						<button
							type="button"
							class={menuItem}
							onClick={() => {
								setMoreOpen(false);
								setSourceOpen(true);
							}}
						>
							<FileCode2 class="h-4 w-4" />
							{t("message.showOriginal")}
						</button>
						<Show when={compact()}>
							<hr class="my-1 border-neutral-100" />
							<p class={menuLabelClass}>{t("common.moveTo")}</p>
							<For each={moveActions()}>
								{(item) => (
									<button
										type="button"
										class={menuItem}
										onClick={() => void runAction(item.action)}
									>
										<Dynamic component={item.icon} size={16} />
										{t(item.labelKey)}
									</button>
								)}
							</For>
							<For each={folders()}>
								{(item) => (
									<button
										type="button"
										class={menuItem}
										onClick={() => {
											setMoreOpen(false);
											void runAction("folder", item.id);
										}}
									>
										<Folder size={16} />
										<span class="truncate">{item.name}</span>
									</button>
								)}
							</For>
						</Show>
					</div>
				</Show>
			</div>

			<MessageSourceDialog
				messageId={props.messageId}
				open={sourceOpen()}
				onOpenChange={setSourceOpen}
			/>
			<MessageSnoozeDialog
				messageId={props.messageId}
				open={snoozeOpen()}
				onOpenChange={setSnoozeOpen}
			/>
		</div>
	);
}

const iconSize = 16;
/** Every desktop button, the divider and the gaps between them, in pixels. */
const FULL_TOOLBAR_WIDTH = 384;
