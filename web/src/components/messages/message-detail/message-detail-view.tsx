import clsx from "clsx";
import { Cloud, ExternalLink } from "lucide-solid";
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
import { ContactDetailsTrigger } from "@/components/contacts/contact-details";
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { MarkAsRead } from "@/components/mark-read";
import { MessageActions } from "@/components/message-actions/message-actions";
import { MessageAttachmentCard } from "@/components/message-attachment-card";
import { MessageAttachmentViewer } from "@/components/message-attachment-viewer";
import { ConversationThread } from "@/components/messages/conversation-thread";
import { EmailHtmlRenderer } from "@/components/messages/email-html-renderer";
import { MessageDetailNavigation } from "@/components/messages/message-detail-navigation";
import { useMessageListVisibility } from "@/components/messages/message-list-visibility";
import { MessageReadingHeaderButton } from "@/components/messages/message-reading-header-button";
import { MessageStateChips } from "@/components/messages/message-state-chips";
import { QuotedEmailToggle } from "@/components/messages/quoted-email-toggle";
import { RecipientList } from "@/components/messages/recipient-list";
import { ScheduledSendBanner } from "@/components/messages/scheduled-send-banner";
import { formatScheduledSendTime } from "@/components/messages/scheduled-send-utils";
import { ThreadMessageActions } from "@/components/messages/thread-message-actions";
import { useLatestMessagesFirst } from "@/components/messages/use-latest-messages-first";
import { useMessageThread } from "@/components/messages/use-message-thread";
import { useShowFullRecipientAddresses } from "@/components/messages/use-show-full-recipient-addresses";
import { VerifiedBadge } from "@/components/messages/verified-badge";
import { MessageDetailSkeleton } from "@/components/page-skeletons";
import { PreviousMessage } from "@/components/previous-message";
import { splitEmailAddressList } from "@/lib/email/address";
import { playEnter } from "@/lib/motion";
import { setOpenSubject } from "@/lib/page-title";
import { formatUserDate } from "@/lib/time/utils";
import { extractCloudAttachments } from "./cloud-attachment-utils";
import { SpamScoreDetails } from "./spam-score-details";
import type { MessageAttachment, MessageDetailResponse } from "./types";
import { useMessageContentScroll } from "./use-message-content-scroll";
import {
	fetchMessageDetail,
	fetchMessageMetadata,
	getCachedMessageDetailForDisplay,
	getMessageBodyDisplay,
	getMessageHeaderParties,
	getOwnAddressForMessage,
	resolveInlineAttachmentUrls,
} from "./utils";

export function MessageDetailView(props: { messageId: string }) {
	const { t } = useLanguage();
	const mailbox = useSelectedMailbox();
	const [data, setData] = createSignal<MessageDetailResponse | null>(null);
	const [loading, setLoading] = createSignal(true);
	const [previewAttachment, setPreviewAttachment] =
		createSignal<MessageAttachment | null>(null);
	const [threadExpanded, setThreadExpanded] = createSignal(false);
	const [latestMessagesFirst] = useLatestMessagesFirst();
	const { enabled: showFullRecipientAddresses } =
		useShowFullRecipientAddresses();
	const list = useMessageListVisibility();
	const thread = useMessageThread(
		() => props.messageId,
		() => data()?.message?.threadId,
	);
	const assistantVisible = false;
	const isAnyPanelVisible = () => list.visible || assistantVisible;
	const { scrollRef, scrolled, handleScroll } = useMessageContentScroll(
		() => props.messageId,
		loading,
	);

	createEffect(() => {
		const message = data()?.message;
		setOpenSubject(message ? message.subject || t("list.noSubject") : null);
	});
	onCleanup(() => setOpenSubject(null));

	let content: HTMLDivElement | undefined;
	createEffect(
		on(
			// Not until the skeleton is gone and the content is in the page.
			() => (loading() ? undefined : data()?.message?.id),
			(id) => {
				if (id) playEnter(content);
			},
		),
	);

	createEffect(() => {
		const messageId = props.messageId;
		let cancelled = false;
		onCleanup(() => {
			cancelled = true;
		});

		async function loadMessage() {
			const cachedData = getCachedMessageDetailForDisplay(messageId);
			if (cachedData?.message && cachedData.body) {
				setData(cachedData);
				setLoading(false);
				if (cachedData.attachments !== undefined) return;
				try {
					const metadata = await fetchMessageMetadata(messageId);
					if (!cancelled)
						setData((current) =>
							current ? { ...current, ...metadata } : current,
						);
				} catch {
					// The message body remains usable if supplemental metadata is unavailable.
				}
				return;
			}
			setLoading(true);
			const nextData = await fetchMessageDetail(messageId);
			if (!cancelled) {
				setData(nextData);
				setLoading(false);
			}
		}

		void loadMessage();
	});

	createEffect(
		on(
			() => props.messageId,
			() => setThreadExpanded(false),
		),
	);

	// Everything derived from a loaded message, computed once per load.
	const view = createMemo(() => {
		const current = data();
		if (!current?.message) return null;
		const { message, body, attachments = [], scheduledAt } = current;
		const currentThreadMessage = {
			...message,
			textBody: body?.textBody ?? null,
			htmlBody: body?.htmlBody ?? null,
			attachments,
		};
		const messageMailbox =
			mailbox.mailboxes.find((item) => item.id === message.mailboxId) ??
			mailbox.selectedMailbox;
		const currentAccountName =
			messageMailbox?.displayName ?? messageMailbox?.localPart;
		const { fromName, fromAddress } = getMessageHeaderParties(
			message,
			currentAccountName,
		);
		const ownAddresses = messageMailbox
			? messageMailbox.senderAddresses?.length
				? messageMailbox.senderAddresses
				: [`${messageMailbox.localPart}@${messageMailbox.hostname}`]
			: [];
		const ownAddress = getOwnAddressForMessage(message, ownAddresses);
		const bodyDisplay = getMessageBodyDisplay(
			body?.textBody,
			body?.htmlBody,
			message.snippet,
			ownAddress,
		);
		return {
			data: current,
			message,
			body,
			attachments,
			// Pictures the body draws are part of it, not files to list.
			files: attachments.filter(
				(attachment) => attachment.disposition === "attachment",
			),
			scheduledAt,
			currentThreadMessage,
			currentAccountName,
			fromName,
			fromAddress,
			ownAddresses,
			ownAddress,
			toEntries: splitEmailAddressList(message.toAddr),
			ccEntries: splitEmailAddressList(message.ccAddr),
			bccEntries: splitEmailAddressList(message.bccAddr),
			bodyDisplay,
			htmlBody: resolveInlineAttachmentUrls(
				bodyDisplay.htmlBody,
				message.id,
				attachments,
			),
			quotedHtml: resolveInlineAttachmentUrls(
				bodyDisplay.quotedHtml,
				message.id,
				attachments,
			),
			cloudAttachmentResult: extractCloudAttachments(bodyDisplay.latestContent),
		};
	});

	const threadProps = (position: "before" | "after") => ({
		get currentMessageId() {
			return view()!.message.id;
		},
		position,
		get messages() {
			return thread.messages;
		},
		get mailboxId() {
			return view()!.message.mailboxId;
		},
		get currentAccountName() {
			return view()!.currentAccountName;
		},
		get ownAddress() {
			return view()!.ownAddress;
		},
		get ownAddresses() {
			return view()!.ownAddresses;
		},
		get latestMessagesFirst() {
			return latestMessagesFirst();
		},
		get showFullRecipientAddresses() {
			return showFullRecipientAddresses();
		},
		get expandedAll() {
			return threadExpanded();
		},
		onExpandedAllChange: setThreadExpanded,
	});

	const recipientStyle = () =>
		showFullRecipientAddresses() ? "full" : "address";

	return (
		<Show when={!loading()} fallback={<MessageDetailSkeleton />}>
			<Show
				when={view()}
				fallback={
					<p class="px-6 py-4 text-sm text-neutral-500">
						{data()?.error ?? t("message.notFound")}
					</p>
				}
			>
				{(v) => (
					<>
						<div
							class={clsx(
								"@container flex py-2 h-12 items-center px-2 border-b sticky top-0 bg-white z-40 gap-3",
								scrolled() ? "border-neutral-200" : "border-transparent",
							)}
						>
							<MessageReadingHeaderButton assistantVisible={assistantVisible} />
							<MessageActions
								messageId={v().message.id}
								mailboxId={v().message.mailboxId}
								senderAddress={v().message.fromAddr}
								direction={v().message.direction}
								folder={v().message.folder}
								unsubscribeUrl={v().data.unsubscribeUrl}
								subject={v().message.subject}
								bodyText={v().body?.textBody}
								ownAddress={v().ownAddress}
								ownAddresses={v().ownAddresses}
								message={v().message}
								messageMeta={v().message}
								bodyHtml={v().body?.htmlBody}
							/>
							<MessageDetailNavigation
								messageId={v().message.id}
								unread={
									v().message.direction === "inbound" && !v().message.read
								}
							/>
						</div>

						<div
							ref={(element) => {
								content = element;
								scrollRef(element);
							}}
							onScroll={handleScroll}
							class="h-full overflow-y-auto overscroll-contain scrollbar-gutter-stable flex-1 min-h-0"
						>
							<Show when={!v().message.read}>
								<MarkAsRead messageId={v().message.id} />
							</Show>

							<h1
								class={clsx(
									!isAnyPanelVisible() ? "pl-16" : "pl-10",
									"pr-6 pb-2 pt-2 text-2xl text-neutral-900",
								)}
								title={v().message.subject ?? t("list.noSubject")}
							>
								{v().message.subject ?? t("list.noSubject")}
							</h1>
							<Show
								when={v().message.spamScore != null || v().message.spamSignals}
							>
								<div class="px-6 pb-4">
									<div class="mx-auto w-full max-w-[640px]">
										<SpamScoreDetails
											score={v().message.spamScore}
											verdict={v().message.spamVerdict}
											signals={v().message.spamSignals}
										/>
									</div>
								</div>
							</Show>
							<ConversationThread
								{...threadProps(latestMessagesFirst() ? "after" : "before")}
							/>
							<article
								class={clsx("px-6 py-4", !isAnyPanelVisible() && "pl-12")}
							>
								<div class="w-full">
									<div class="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 pb-5 pl-4">
										<div class="flex min-w-0 items-start gap-3">
											<ContactAvatar
												mailboxId={v().message.mailboxId}
												address={v().message.fromAddr}
												name={v().fromName}
												hasManagedAvatar={v().message.direction === "inbound"}
												class="mt-2"
											/>
											<div class="flex-1 min-w-0">
												<p class="text-sm text-neutral-900 mt-1.25 flex flex-row items-center gap-1 w-full  overflow-hidden">
													<b class="whitespace-nowrap">
														<Show
															when={v().message.direction === "inbound"}
															fallback={v().fromName}
														>
															<ContactDetailsTrigger
																mailboxId={v().message.mailboxId}
																address={v().message.fromAddr}
																name={v().fromName}
															/>
														</Show>
													</b>
													<Show when={v().message.verifiedSender}>
														<VerifiedBadge
															address={v().message.fromAddr}
															explain
														/>
													</Show>{" "}
													<span class="text-neutral-500 text-xs flex-1 overflow-hidden text-ellipsis min-w-0">
														&lt;{v().fromAddress}&gt;
													</span>
												</p>
												<p class="text-xs text-neutral-500">
													{t("source.to").toLowerCase()}{" "}
													<RecipientList
														entries={v().toEntries}
														mailboxId={v().message.mailboxId}
														style={recipientStyle()}
													/>
												</p>
												<Show when={v().ccEntries.length > 0}>
													<p class="text-xs text-neutral-500">
														{t("message.cc")}{" "}
														<RecipientList
															entries={v().ccEntries}
															mailboxId={v().message.mailboxId}
															style={recipientStyle()}
														/>
													</p>
												</Show>
												<Show when={v().bccEntries.length > 0}>
													<p class="text-xs text-neutral-500">
														{t("message.bcc")}{" "}
														<RecipientList
															entries={v().bccEntries}
															mailboxId={v().message.mailboxId}
															style={recipientStyle()}
														/>
													</p>
												</Show>
											</div>
										</div>
										<div class="flex shrink-0 items-center gap-2">
											<MessageStateChips message={v().message} />
											<p class="text-xs">
												{v().scheduledAt
													? formatScheduledSendTime(v().scheduledAt!, t)
													: formatUserDate(v().message.createdAt, {
															month: "short",
															day: "2-digit",
															year: "numeric",
															hour: "2-digit",
															minute: "2-digit",
														})}
											</p>
											<ThreadMessageActions
												message={v().currentThreadMessage}
												mailboxId={v().message.mailboxId}
												ownAddress={v().ownAddress}
												ownAddresses={v().ownAddresses}
												starOnly={
													!thread.messages.some(
														(threadMessage) =>
															threadMessage.id === v().message.id,
													) ||
													!thread.messages.some(
														(threadMessage) =>
															threadMessage.id !== v().message.id,
													)
												}
											/>
										</div>
									</div>
									<Show when={v().scheduledAt}>
										{(scheduledAt) => (
											<div class="pl-10">
												<ScheduledSendBanner
													messageId={v().message.id}
													scheduledAt={scheduledAt()}
												/>
											</div>
										)}
									</Show>
									<div class="prose max-w-none pl-16 text-neutral-900">
										<Show
											when={v().htmlBody}
											fallback={
												<pre class="whitespace-pre-wrap text-sm text mx-auto">
													{v().cloudAttachmentResult.content}
												</pre>
											}
										>
											{(html) => (
												<EmailHtmlRenderer class="mx-auto" html={html()} />
											)}
										</Show>
										<Show when={v().quotedHtml}>
											{(quoted) => <QuotedEmailToggle html={quoted()} />}
										</Show>
										<For each={v().bodyDisplay.quotedContent}>
											{(quotedContent) => (
												<PreviousMessage message={quotedContent} />
											)}
										</For>
									</div>
									<Show when={v().cloudAttachmentResult.attachments.length > 0}>
										<section class="mt-8 border-t border-neutral-100 py-6 pl-16">
											<h2 class="mb-3 text-sm font-semibold text-neutral-900">
												{t("message.cloudFiles", {
													count: v().cloudAttachmentResult.attachments.length,
												})}
											</h2>
											<div class="grid gap-2 sm:grid-cols-2">
												<For each={v().cloudAttachmentResult.attachments}>
													{(attachment) => (
														<a
															href={attachment.url}
															target="_blank"
															rel="noreferrer"
															class="flex items-center gap-3 rounded-lg border border-neutral-200 p-3 text-left hover:border-blue-200 hover:bg-blue-50/40"
														>
															<Cloud class="h-5 w-5 shrink-0 text-blue-600" />
															<span class="min-w-0 flex-1">
																<span class="block truncate text-sm font-medium text-neutral-900">
																	{attachment.filename}
																</span>
																<span class="block text-xs text-neutral-500">
																	{t("message.openFrom", {
																		provider: attachment.provider,
																	})}
																</span>
															</span>
															<ExternalLink class="h-4 w-4 shrink-0 text-neutral-400" />
														</a>
													)}
												</For>
											</div>
										</section>
									</Show>
									<Show when={v().files.length > 0}>
										<section class="mt-8 border-t border-neutral-100 py-6 pl-16">
											<h2 class="mb-3 text-sm font-semibold text-neutral-900">
												{t("message.attachments", {
													count: v().files.length,
												})}
											</h2>
											<div class="grid gap-2 sm:grid-cols-2">
												<For each={v().files}>
													{(attachment) => (
														<MessageAttachmentCard
															attachment={attachment}
															messageId={v().message.id}
															onPreview={setPreviewAttachment}
														/>
													)}
												</For>
											</div>
										</section>
									</Show>
								</div>
							</article>
							<ConversationThread
								{...threadProps(latestMessagesFirst() ? "before" : "after")}
							/>
							<MessageAttachmentViewer
								attachment={previewAttachment()}
								messageId={v().message.id}
								open={previewAttachment() !== null}
								onOpenChange={(open) => {
									if (!open) setPreviewAttachment(null);
								}}
							/>
						</div>
					</>
				)}
			</Show>
		</Show>
	);
}
