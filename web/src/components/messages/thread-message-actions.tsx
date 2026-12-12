import {
	FileCode2,
	Forward,
	Mail,
	MailOpen,
	MoreVertical,
	Reply,
	ReplyAll,
	Star,
} from "lucide-solid";
import { createEffect, createSignal, For, on, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { useCompose } from "@/components/compose/compose-context";
import { useLanguage } from "@/components/language-provider";
import type { ReplyMode } from "@/components/message-actions/types";
import {
	createForwardDraft,
	createReplyDraft,
	getMoveMessageActions,
	getReplyRecipients,
	getReplyThreading,
	hasAdditionalRecipients,
	runSingleMessageAction,
} from "@/components/message-actions/utils";
import { getOwnAddressForMessage } from "@/components/messages/message-detail/utils";
import { MessageSourceDialog } from "@/components/messages/message-source-dialog";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { useDismiss } from "@/hooks/use-dismiss";
import { toastAction } from "@/lib/toast";
import { toggleMessageStar } from "./message-list-row-actions-utils";
import type { ThreadMessageActionsProps } from "./thread-message-actions-types";

export function ThreadMessageActions(props: ThreadMessageActionsProps) {
	const { t } = useLanguage();
	const compose = useCompose();
	const [starred, setStarred] = createSignal(props.message.starred);
	const [moreOpen, setMoreOpen] = createSignal(false);
	let moreMenu: HTMLDivElement | undefined;
	useDismiss(
		moreOpen,
		() => setMoreOpen(false),
		() => moreMenu,
	);
	const [sourceOpen, setSourceOpen] = createSignal(false);
	const [pending, setPending] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);
	const message = () => props.message;
	const ownAddresses = () => props.ownAddresses ?? [];
	const canReplyAll = () => hasAdditionalRecipients(message(), ownAddresses());
	const moveActions = () =>
		getMoveMessageActions(message().folder, message().direction);
	const replyFromAddress = () =>
		ownAddresses().length > 0
			? getOwnAddressForMessage(message(), ownAddresses())
			: props.ownAddress;

	createEffect(
		on(
			() => props.message.starred,
			(value) => setStarred(value),
		),
	);
	createEffect(
		on(
			() => props.starOnly ?? false,
			(starOnly) => {
				if (starOnly) setMoreOpen(false);
			},
		),
	);

	async function onToggleStar() {
		setPending(true);
		setError(null);
		try {
			setStarred(await toggleMessageStar(message().id, !starred()));
		} catch (nextError) {
			setError(
				nextError instanceof Error
					? nextError.message
					: t("message.error.star"),
			);
		} finally {
			setPending(false);
		}
	}

	async function onReply(mode: ReplyMode) {
		setMoreOpen(false);
		setPending(true);
		setError(null);
		try {
			const draftId = await createReplyDraft({
				mailboxId: props.mailboxId,
				senderAddress: message().fromAddr,
				ownAddress: replyFromAddress(),
				subject: message().subject,
				bodyText: message().textBody,
				bodyHtml: message().htmlBody,
				sentAt: message().createdAt,
				recipients: getReplyRecipients(message(), ownAddresses(), mode),
				threading: getReplyThreading(message()),
			});
			compose.openDraftComposer(draftId);
		} catch (nextError) {
			setError(
				nextError instanceof Error
					? nextError.message
					: t("message.error.reply"),
			);
		} finally {
			setPending(false);
		}
	}

	async function onForward() {
		setMoreOpen(false);
		setPending(true);
		setError(null);
		try {
			const draftId = await createForwardDraft({
				mailboxId: props.mailboxId,
				ownAddress: replyFromAddress(),
				message: message(),
				bodyText: message().textBody,
				bodyHtml: message().htmlBody,
			});
			compose.openDraftComposer(draftId);
		} catch (nextError) {
			setError(
				nextError instanceof Error
					? nextError.message
					: t("message.error.forward"),
			);
		} finally {
			setPending(false);
		}
	}

	async function onMessageAction(
		action: Parameters<typeof runSingleMessageAction>[1],
	) {
		setMoreOpen(false);
		setPending(true);
		setError(null);
		try {
			await runSingleMessageAction(message().id, action);
			toastAction(action, [message().id]);
		} catch (nextError) {
			setError(
				nextError instanceof Error
					? nextError.message
					: t("message.error.update"),
			);
		} finally {
			setPending(false);
		}
	}

	return (
		<div class="flex items-center gap-0.5">
			<Show when={error()}>
				<span
					class="mr-1 max-w-32 truncate text-xs text-red-600"
					title={error()!}
				>
					{error()}
				</span>
			</Show>
			<Tooltip label={starred() ? t("message.removeStar") : t("message.star")}>
				<Button
					type="button"
					variant="ghost"
					size="sm"
					class="h-8 w-8 px-0"
					aria-label={starred() ? t("message.removeStar") : t("message.star")}
					aria-pressed={starred()}
					disabled={pending()}
					onClick={() => void onToggleStar()}
				>
					<Star
						class={
							starred() ? "h-4 w-4 fill-amber-400 text-amber-400" : "h-4 w-4"
						}
					/>
				</Button>
			</Tooltip>
			<Show when={!props.starOnly}>
				<Tooltip label={t("message.reply")}>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						class="h-8 w-8 px-0"
						aria-label={t("message.reply")}
						disabled={pending()}
						onClick={() => void onReply("reply")}
					>
						<Reply class="h-4 w-4" />
					</Button>
				</Tooltip>
				<div class="relative" ref={moreMenu}>
					<Tooltip label={t("common.moreActions")}>
						<Button
							type="button"
							variant="ghost"
							size="sm"
							class="h-8 w-8 px-0"
							aria-label={t("common.moreActions")}
							aria-expanded={moreOpen()}
							disabled={pending()}
							onClick={() => setMoreOpen((open) => !open)}
						>
							<MoreVertical class="h-4 w-4" />
						</Button>
					</Tooltip>
					<Show when={moreOpen()}>
						<div class="menu-enter absolute right-0 z-30 mt-1 w-56 rounded-xl border border-neutral-200 bg-white p-2 text-neutral-700 shadow-lg">
							<button
								type="button"
								class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-neutral-100"
								onClick={() => void onReply("reply")}
							>
								<Reply class="h-4 w-4" /> {t("message.reply")}
							</button>
							<Show when={canReplyAll()}>
								<button
									type="button"
									class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-neutral-100"
									onClick={() => void onReply("replyAll")}
								>
									<ReplyAll class="h-4 w-4" /> {t("message.replyAll")}
								</button>
							</Show>
							<button
								type="button"
								class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-neutral-100"
								onClick={() => void onForward()}
							>
								<Forward class="h-4 w-4" /> {t("message.forward")}
							</button>
							<button
								type="button"
								class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-neutral-100"
								onClick={() => {
									setMoreOpen(false);
									setSourceOpen(true);
								}}
							>
								<FileCode2 class="h-4 w-4" /> {t("message.showOriginal")}
							</button>
							<hr class="my-1 border-neutral-100" />
							<button
								type="button"
								class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-neutral-100"
								onClick={() =>
									void onMessageAction(message().read ? "unread" : "read")
								}
							>
								<Show
									when={message().read}
									fallback={<MailOpen class="h-4 w-4" />}
								>
									<Mail class="h-4 w-4" />
								</Show>
								{message().read ? t("common.markUnread") : t("common.markRead")}
							</button>
							<For each={moveActions()}>
								{(item) => (
									<button
										type="button"
										class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-neutral-100"
										onClick={() => void onMessageAction(item.action)}
									>
										<Dynamic component={item.icon} size={16} />{" "}
										{t(item.labelKey)}
									</button>
								)}
							</For>
						</div>
					</Show>
				</div>
				<MessageSourceDialog
					messageId={message().id}
					open={sourceOpen()}
					onOpenChange={setSourceOpen}
				/>
			</Show>
		</div>
	);
}
