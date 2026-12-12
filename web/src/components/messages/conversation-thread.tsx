import clsx from "clsx";
import { ChevronsUpDown, Paperclip } from "lucide-solid";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	on,
	onCleanup,
	Show,
} from "solid-js";
import { ContactAvatar } from "@/components/contacts/contact-avatar";
import { useLanguage } from "@/components/language-provider";
import { runSingleMessageAction } from "@/components/message-actions/utils";
import { MessageAttachmentCard } from "@/components/message-attachment-card";
import { MessageAttachmentViewer } from "@/components/message-attachment-viewer";
import type {
	MessageAttachment,
	MessageDetailResponse,
} from "@/components/messages/message-detail/types";
import {
	fetchMessageDetail,
	getMessageBodyDisplay,
	resolveInlineAttachmentUrls,
} from "@/components/messages/message-detail/utils";
import { QuotedEmailToggle } from "@/components/messages/quoted-email-toggle";
import { VerifiedBadge } from "@/components/messages/verified-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatUserDate } from "@/lib/time/utils";
import { cn } from "@/lib/utils";
import type {
	ConversationMessageCardProps,
	ConversationThreadProps,
} from "./conversation-thread-types";
import {
	getConversationRecipients,
	getConversationSender,
	getConversationSenderEmail,
	partitionThread,
} from "./conversation-thread-utils";
import { EmailHtmlRenderer } from "./email-html-renderer";
import { useMessageListVisibility } from "./message-list-visibility";
import { ThreadMessageActions } from "./thread-message-actions";

/**
 * The other messages in a conversation, ordered oldest to newest and collapsed
 * until opened. Readers can also expand the full visible portion at once.
 */
export function ConversationThread(props: ConversationThreadProps) {
	const { t } = useLanguage();
	const slice = createMemo(() =>
		partitionThread(
			props.messages,
			props.currentMessageId,
			props.position,
			props.latestMessagesFirst,
		),
	);
	const firstMessage = () => slice()[0];
	const lastMessage = () => slice().at(-1)!;
	const middleMessages = () => slice().slice(1, -1);
	const collapsed = () => !props.expandedAll && middleMessages().length > 0;
	const collapsedLabel = () =>
		t(
			props.position === "before"
				? "thread.messagesCollapsed.older"
				: "thread.messagesCollapsed.newer",
			{ count: middleMessages().length },
		);
	const card = (message: () => ConversationMessageCardProps["message"]) => (
		<ConversationMessageCard
			message={message()}
			mailboxId={props.mailboxId}
			currentAccountName={props.currentAccountName}
			ownAddress={props.ownAddress}
			ownAddresses={props.ownAddresses}
			showFullRecipientAddresses={props.showFullRecipientAddresses ?? false}
		/>
	);

	return (
		<Show when={slice().length > 0}>
			<section
				aria-label={
					props.position === "before" ? t("thread.earlier") : t("thread.later")
				}
				class={cn(
					props.position === (props.latestMessagesFirst ? "before" : "after")
						? "pb-6"
						: "",
				)}
			>
				<ol
					class={cn(
						!collapsed() && "divide-y divide-neutral-200/50",
						props.latestMessagesFirst ? "border-t" : "border-b",
						"border-neutral-200",
					)}
				>
					<li class="border-t-0">{card(firstMessage)}</li>
					<Show
						when={collapsed()}
						fallback={
							<For each={middleMessages()}>
								{(message) => <li>{card(() => message)}</li>}
							</For>
						}
					>
						<li class="flex items-center justify-center gap-1 py-2 text-center border-y border-neutral-100 h-px my-4">
							<span class="bg-white px-6 flex flex-row items-center gap-2">
								<span class="text-sm font-medium text-neutral-600">
									{collapsedLabel()}
								</span>
								<button
									type="button"
									onClick={() => props.onExpandedAllChange(true)}
									aria-label={t("thread.expand", { label: collapsedLabel() })}
									title={t("thread.expand", { label: collapsedLabel() })}
									class="inline-flex h-6 w-6 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
								>
									<ChevronsUpDown class="h-4 w-4" />
								</button>
							</span>
						</li>
					</Show>
					<Show when={lastMessage().id !== firstMessage().id}>
						<li>{card(lastMessage)}</li>
					</Show>
				</ol>
			</section>
		</Show>
	);
}

function ConversationMessageCard(props: ConversationMessageCardProps) {
	const { t } = useLanguage();
	const [locallyExpanded, setLocallyExpanded] = createSignal(
		props.defaultExpanded ?? false,
	);
	const [locallyRead, setLocallyRead] = createSignal(props.message.read);
	// The thread endpoint lists headers only; a member's body and attachments
	// arrive from that message's own detail call when the card is first opened.
	const [detail, setDetail] = createSignal<MessageDetailResponse | null>(null);
	const [loadingBody, setLoadingBody] = createSignal(false);
	const [preview, setPreview] = createSignal<MessageAttachment | null>(null);
	const expanded = locallyExpanded;
	const sender = () =>
		getConversationSender(props.message, props.currentAccountName);
	const senderEmail = () => getConversationSenderEmail(props.message);
	const recipients = () =>
		getConversationRecipients(
			props.message,
			props.showFullRecipientAddresses ? "full" : "address",
		);
	const outbound = () => props.message.direction === "outbound";
	const memberAttachments = () =>
		detail()?.attachments ?? props.message.attachments;
	const attachments = () =>
		memberAttachments().filter(
			(attachment) => attachment.disposition === "attachment",
		);
	const list = useMessageListVisibility();
	const isAssistantOpen = false;
	const isAnyPanelVisible = () => list.visible || isAssistantOpen;

	createEffect(
		on(
			() => props.message.read,
			(read) => setLocallyRead(read),
		),
	);

	createEffect(() => {
		const id = props.message.id;
		if (!expanded() || detail()) return;
		let cancelled = false;
		onCleanup(() => {
			cancelled = true;
		});
		setLoadingBody(true);
		void fetchMessageDetail(id)
			.then((next) => {
				if (!cancelled) setDetail(next);
			})
			.catch(() => {})
			.finally(() => {
				if (!cancelled) setLoadingBody(false);
			});
	});

	const body = createMemo(() => {
		const current = detail();
		if (!expanded() || !current) return null;
		const message = props.message;
		const display = getMessageBodyDisplay(
			current.body?.textBody ?? message.textBody,
			current.body?.htmlBody ?? message.htmlBody,
			message.snippet,
		);
		return {
			html: resolveInlineAttachmentUrls(
				display.htmlBody,
				message.id,
				memberAttachments(),
			),
			text: display.latestContent,
			quotedHtml: resolveInlineAttachmentUrls(
				display.quotedHtml,
				message.id,
				memberAttachments(),
			),
		};
	});

	return (
		<article
			class={cn(
				"bg-white transition-colors px-6",
				!expanded() && "hover:bg-neutral-50",
				!isAnyPanelVisible() && "pl-12",
			)}
		>
			<div class="w-full">
				<div class="flex w-full flex-wrap items-start gap-x-3 py-3 pl-4">
					<button
						type="button"
						onClick={() => {
							const shouldExpand = !locallyExpanded();
							setLocallyExpanded(shouldExpand);
							if (!shouldExpand || locallyRead()) return;
							setLocallyRead(true);
							void runSingleMessageAction(props.message.id, "read").catch(() =>
								setLocallyRead(false),
							);
						}}
						aria-expanded={expanded()}
						class="flex min-w-0 flex-1 basis-40 items-center gap-3 text-left cursor-pointer"
					>
						<ContactAvatar
							mailboxId={props.mailboxId}
							address={props.message.fromAddr}
							name={sender()}
							hasManagedAvatar={props.message.fromContactHasAvatar}
							class={expanded() ? "mt-1" : ""}
						/>
						<span class="min-w-0 flex-1">
							<div class="flex flex-col">
								<span
									class={cn(
										"truncate text-sm font-semibold mt-1",
										locallyRead() || outbound()
											? "text-neutral-900"
											: "font-semibold text-neutral-900",
									)}
								>
									{sender()}
									<Show when={props.message.verifiedSender}>
										<VerifiedBadge
											address={props.message.fromAddr}
											class="ml-1"
										/>
									</Show>
									<Show when={expanded()}>
										<span class="text-xs ml-1 opacity-50 font-normal">
											&lt;{senderEmail()}&gt;
										</span>
									</Show>
								</span>
								<Show when={expanded() && recipients()}>
									<span class="text-xs font-normal text-neutral-500">
										{t("thread.to", { recipients: recipients() })}
									</span>
								</Show>
							</div>
							<Show when={!expanded()}>
								<span
									class={clsx(
										!locallyRead() ? "font-semibold" : "text-neutral-500",
										"block truncate text-[13px]",
									)}
								>
									{props.message.snippet || t("thread.noPreview")}
								</span>
							</Show>
						</span>
					</button>
					<span
						class={clsx(
							!locallyRead() ? "font-semibold" : "",
							"flex shrink-0 items-center gap-2 text-xs mr-2 mt-2",
						)}
					>
						<Show when={attachments().length > 0}>
							<Paperclip
								class="h-3.5 w-3.5"
								aria-label={t("thread.attachmentCount", {
									count: attachments().length,
								})}
							/>
						</Show>
						{formatUserDate(props.message.createdAt, {
							month: "short",
							day: "2-digit",
							year: "numeric",
							hour: "2-digit",
							minute: "2-digit",
						})}
					</span>
					<ThreadMessageActions
						message={props.message}
						mailboxId={props.mailboxId}
						ownAddress={props.ownAddress}
						ownAddresses={props.ownAddresses}
						starOnly={!expanded()}
					/>
				</div>
				<Show when={expanded() && (body() || loadingBody())}>
					<div class="pb-4 pl-16 pt-2">
						{/* Here, not beside the name: that sits inside the expand button. */}
						<Show when={props.message.verifiedSender}>
							<div class="mb-2 flex items-center gap-1.5 text-xs text-neutral-500">
								<VerifiedBadge address={props.message.fromAddr} explain />
								{t("message.verifiedTitle")}
							</div>
						</Show>
						<Show
							when={body()}
							fallback={
								<div class="space-y-2">
									<Skeleton class="h-4 w-3/4" />
									<Skeleton class="h-4 w-1/2" />
								</div>
							}
						>
							{(current) => (
								<>
									<Show
										when={current().html}
										fallback={
											<pre class="whitespace-pre-wrap font-sans text-sm text-neutral-900">
												{current().text}
											</pre>
										}
									>
										{(html) => <EmailHtmlRenderer html={html()} />}
									</Show>
									<Show when={current().quotedHtml}>
										{(quoted) => <QuotedEmailToggle html={quoted()} />}
									</Show>
								</>
							)}
						</Show>
						<Show when={attachments().length > 0}>
							<div class="mt-4 grid gap-2 sm:grid-cols-2">
								<For each={attachments()}>
									{(attachment) => (
										<MessageAttachmentCard
											attachment={attachment}
											messageId={props.message.id}
											onPreview={setPreview}
										/>
									)}
								</For>
							</div>
							<MessageAttachmentViewer
								attachment={preview()}
								messageId={props.message.id}
								open={preview() !== null}
								onOpenChange={(open) => {
									if (!open) setPreview(null);
								}}
							/>
						</Show>
					</div>
				</Show>
			</div>
		</article>
	);
}
