import { useNavigate } from "@solidjs/router";
import {
	Archive,
	BellOff,
	Clock,
	FileCode2,
	Forward,
	Mail,
	MailOpen,
	MoreVertical,
	Reply,
	ReplyAll,
	ShieldAlert,
	Trash2,
} from "lucide-solid";
import { createMemo, createSignal, For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { useCompose } from "@/components/compose/compose-context";
import { useLanguage } from "@/components/language-provider";
import { MessageSourceDialog } from "@/components/messages/message-source-dialog";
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
import { MessageSnoozeDialog } from "./message-snooze-dialog";
import type { MessageActionsProps, ReplyMode } from "./types";
import {
	confirmTrashWithoutUnsubscribe,
	createForwardDraft,
	createReplyDraft,
	getMessageActionRedirect,
	getMessageBackHref,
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

	async function runAction(action: BulkMessageAction) {
		setMoreOpen(false);
		setPendingAction(action);
		setError(null);
		try {
			await runSingleMessageAction(props.messageId, action);
			const redirect = getMessageActionRedirect(action);
			if (redirect) navigate(redirect);
			refresh();
		} catch {
			setError(t("actions.error.update"));
		} finally {
			setPendingAction(null);
		}
	}

	// In Trash and Spam the delete button removes the message for good instead of
	// being a no-op, after the user confirms.
	const canDeleteForever = () => supportsPermanentDelete(props.folder);
	async function deleteForever() {
		if (!window.confirm(getPermanentDeleteConfirmText(1, t))) return;
		setMoreOpen(false);
		setPendingAction("delete");
		setError(null);
		try {
			await runSingleMessageAction(props.messageId, "delete");
			navigate(getMessageBackHref(props.direction, props.folder));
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
				if (props.folder !== "archived") void runAction("archive");
			},
		},
		{
			key: "y",
			label: t("shortcut.archiveMessage"),
			category: "Actions" as const,
			action: () => {
				if (props.folder !== "archived") void runAction("archive");
			},
		},
		{
			key: "#",
			label: t("shortcut.moveToTrash"),
			category: "Actions" as const,
			action: () => {
				if (props.folder !== "trash") void runAction("trash");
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
				if (props.folder !== "spam" && props.direction === "inbound")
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
	const markAction = (): BulkMessageAction => (props.read ? "unread" : "read");
	const moveActions = () =>
		getMoveMessageActions(props.folder, props.direction);
	const menuItem =
		"flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-neutral-700 hover:bg-neutral-100 disabled:text-neutral-400";
	const canForward = () => !!props.message && !!props.messageMeta;

	return (
		<div class="flex flex-wrap items-center gap-3 text-neutral-600 flex-1 min-w-0">
			<Show when={error()}>
				<span class="text-xs text-red-600">{error()}</span>
			</Show>

			<Show
				when={!isMobile()}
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
								props.folder === "spam" ||
								props.direction !== "inbound"
							}
							onClick={() => runAction("spam")}
						>
							<ShieldAlert size={iconSize} />
						</Button>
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
						disabled={disabled() || props.folder === "archived"}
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
							disabled() ||
							props.folder === "spam" ||
							props.direction !== "inbound"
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
				<span class="h-5 mx-2 bg-gray-200 w-px inline-block" />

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

				<Tooltip
					label={props.read ? t("common.markUnread") : t("common.markRead")}
				>
					<Button
						variant="ghost"
						size="roundedSM"
						aria-label={
							props.read ? t("common.markUnread") : t("common.markRead")
						}
						disabled={disabled()}
						onClick={() => runAction(markAction())}
					>
						<Show when={props.read} fallback={<MailOpen size={iconSize} />}>
							<Mail size={iconSize} />
						</Show>
					</Button>
				</Tooltip>
			</Show>
			<div class="relative" ref={moreMenu}>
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
					<div class="absolute right-0 top-8 z-20 w-54 rounded-xl border border-neutral-200 bg-white p-2 shadow-lg">
						<Show when={isMobile()}>
							<button
								type="button"
								class={menuItem}
								disabled={props.folder === "archived"}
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
							<button
								type="button"
								class={menuItem}
								onClick={() => void runAction(markAction())}
							>
								<Show when={props.read} fallback={<MailOpen class="h-4 w-4" />}>
									<Mail class="h-4 w-4" />
								</Show>
								{props.read ? t("common.markUnread") : t("common.markRead")}
							</button>
							<hr class="my-1 border-neutral-100" />
						</Show>
						<Show
							when={
								props.direction === "inbound" &&
								(props.folder === "inbox" || props.folder === "snoozed")
							}
						>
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
								disabled={!props.unsubscribeUrl && props.folder === "trash"}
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
						<hr class="my-1 border-neutral-100" />
						<p class="mt-1 px-3 pb-1 pt-2 text-sm font-medium text-neutral-500">
							{t("common.moveTo")}
						</p>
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

			<span class="flex-1" />
		</div>
	);
}

const iconSize = 16;
