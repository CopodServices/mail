import { useNavigate } from "@solidjs/router";
import {
	ChevronUp,
	FileText,
	Forward,
	Maximize2,
	Minimize2,
	Minus,
	Paperclip,
	Reply,
	Trash2,
	X,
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
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Tooltip } from "@/components/ui/tooltip";
import { apiFetch } from "@/lib/api/client";
import {
	type DraftInput,
	deleteDraft,
	removeDraftAttachment,
	saveDraft,
	sendMessage,
	uploadDraftAttachments,
} from "@/lib/api/endpoints";
import { formatEmailAddress, getEmailAddress } from "@/lib/email/address";
import { cn } from "@/lib/utils";
import type { ComposeAttachmentPolicy } from "./attachment-policy-types";
import { RecipientInput } from "./recipient-input";
import {
	completeRecipientEntry,
	headerToRecipients,
	isValidRecipient,
	recipientsToHeader,
} from "./recipient-utils";
import { RichTextEditor } from "./rich-text-editor";
import {
	applyMailboxSignatureHtml,
	hasMeaningfulHtml,
	htmlToPlainText,
	joinQuotedHtml,
	splitQuotedHtml,
	textToHtml,
} from "./rich-text-utils";
import { ScheduleSendMenu } from "./schedule-send-menu";
import type {
	ComposeAttachment,
	ComposeStoredAttachment,
	ComposeThreading,
} from "./types";
import { fetchDraft, formatAttachmentSize } from "./utils";

type Toast = { type: "success" | "error"; message: string } | null;

const attachmentChip =
	"flex max-w-full shrink-0 items-center gap-2 rounded-lg bg-neutral-100 px-2 py-1 text-xs";
const chipRemove =
	"rounded-full p-1 text-neutral-400 hover:bg-neutral-200 hover:text-neutral-700";
const headerButton =
	"rounded p-1 hover:bg-neutral-700 dark:hover:bg-neutral-200 hover:text-white";

export function ComposeForm(props: {
	mode?: "page" | "popup";
	draftIdToLoad?: string | null;
	onClose?: () => void;
}) {
	const { t } = useLanguage();
	const navigate = useNavigate();
	const mailbox = useSelectedMailbox();
	const mode = () => props.mode ?? "page";
	const [draftId, setDraftId] = createSignal<string | null>(null);
	const [to, setTo] = createSignal<string[]>([]);
	const [cc, setCc] = createSignal<string[]>([]);
	const [bcc, setBcc] = createSignal<string[]>([]);
	const [showCc, setShowCc] = createSignal(false);
	const [showBcc, setShowBcc] = createSignal(false);
	const [threading, setThreading] = createSignal<ComposeThreading | null>(null);
	const [subject, setSubject] = createSignal("");
	// The body is HTML; quoted/forwarded content is kept aside and folded.
	const [html, setHtml] = createSignal("");
	const [quotedHtml, setQuotedHtml] = createSignal<string | null>(null);
	const [attachments, setAttachments] = createSignal<ComposeAttachment[]>([]);
	// Attachments the draft already holds server-side (a forwarded message's files).
	const [storedAttachments, setStoredAttachments] = createSignal<
		ComposeStoredAttachment[]
	>([]);
	const [attachmentPolicy, setAttachmentPolicy] =
		createSignal<ComposeAttachmentPolicy>({
			maxMb: 25,
			warnThresholdBytes: 12_500_000,
		});
	const [draggingFiles, setDraggingFiles] = createSignal(false);
	const [modalMode, setModalMode] = createSignal(false);
	const [minimized, setMinimized] = createSignal(false);
	const [toast, setToast] = createSignal<Toast>(null);
	const [loading, setLoading] = createSignal(false);
	const [loadingDraft, setLoadingDraft] = createSignal(false);
	const [deletingDraft, setDeletingDraft] = createSignal(false);
	const [scheduledAt, setScheduledAt] = createSignal<Date | null>(null);
	const [loadedDraftMailboxId, setLoadedDraftMailboxId] = createSignal<
		string | null
	>(null);
	const [loadedDraftFrom, setLoadedDraftFrom] = createSignal<string | null>(
		null,
	);
	const [selectedFrom, setSelectedFrom] = createSignal("");
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	let draftGeneration = 0;
	let attachmentInput: HTMLInputElement | undefined;
	let fileDragDepth = 0;
	let previousSignature = "";

	createEffect(() => {
		if (!mailbox.selectedMailbox && mailbox.mailboxes.length === 1)
			mailbox.setSelectedMailbox(mailbox.mailboxes[0]);
	});

	createEffect(() => {
		let active = true;
		onCleanup(() => {
			active = false;
		});
		void apiFetch("/api/attachment-policy", { cache: "no-store" })
			.then(async (response) => {
				if (!response.ok || !active) return;
				const payload = (await response.json()) as {
					data?: { max_mb?: number; warn_threshold_bytes?: number };
				};
				setAttachmentPolicy({
					maxMb: payload.data?.max_mb ?? 25,
					warnThresholdBytes: payload.data?.warn_threshold_bytes ?? 0,
				});
			})
			.catch(() => {});
	});

	const senderAddresses = createMemo(() => {
		const selected = mailbox.selectedMailbox;
		if (!selected) return [];
		return selected.senderAddresses?.length
			? selected.senderAddresses
			: [`${selected.localPart}@${selected.hostname}`];
	});
	const senderOptions = createMemo(() =>
		mailbox.mailboxes.flatMap((item) => {
			const addresses = item.senderAddresses?.length
				? item.senderAddresses
				: [`${item.localPart}@${item.hostname}`];
			return addresses.map((address) => ({ mailbox: item, address }));
		}),
	);
	const fromAddr = () =>
		mailbox.selectedMailbox && selectedFrom()
			? formatEmailAddress(selectedFrom(), mailbox.selectedMailbox.displayName)
			: "";
	// A recipient typed as a bare mailbox name belongs to the domain the sender
	// writes from, so `maya` means maya@example.test rather than nothing.
	const recipientDomain = () =>
		getEmailAddress(selectedFrom()).split("@")[1] ??
		mailbox.selectedMailbox?.hostname ??
		"";

	createEffect(() => {
		const addresses = senderAddresses();
		if (!addresses.length) {
			setSelectedFrom("");
			return;
		}
		if (!addresses.includes(selectedFrom())) setSelectedFrom(addresses[0]);
	});

	createEffect(() => {
		if (!toast()) return;
		const timer = setTimeout(() => setToast(null), 3200);
		onCleanup(() => clearTimeout(timer));
	});

	createEffect(() => {
		const idToLoad = props.draftIdToLoad;
		if (!idToLoad) return;

		let cancelled = false;
		onCleanup(() => {
			cancelled = true;
		});
		setLoadingDraft(true);
		fetchDraft(idToLoad)
			.then((draft) => {
				if (cancelled) return;

				setDraftId(draft.id);
				setScheduledAt(null);
				// A stored draft can hold a bare mailbox name; resolve it against the
				// domain the draft is written from so it loads ready to send.
				const draftDomain = getEmailAddress(draft.fromAddr).split("@")[1] ?? "";
				setTo(headerToRecipients(draft.toAddr, draftDomain));
				const draftCc = headerToRecipients(draft.ccAddr, draftDomain);
				const draftBcc = headerToRecipients(draft.bccAddr, draftDomain);
				setCc(draftCc);
				setBcc(draftBcc);
				setShowCc(draftCc.length > 0);
				setShowBcc(draftBcc.length > 0);
				setThreading(
					draft.inReplyTo || draft.threadId
						? {
								inReplyTo: draft.inReplyTo ?? null,
								references: draft.references ?? null,
								threadId: draft.threadId ?? null,
							}
						: null,
				);
				setSubject(draft.subject ?? "");
				const stored = splitQuotedHtml(
					draft.htmlBody || textToHtml(draft.textBody),
				);
				setHtml(stored.body);
				setQuotedHtml(stored.quoted);
				setStoredAttachments(
					draft.attachments?.filter(
						(item) => item.disposition === "attachment",
					) ?? [],
				);
				setLoadedDraftMailboxId(draft.mailboxId);
				setLoadedDraftFrom(getEmailAddress(draft.fromAddr).toLowerCase());
			})
			.catch((err) => {
				if (cancelled) return;
				const message =
					err instanceof Error ? err.message : t("compose.error.loadDraft");
				setToast({ type: "error", message });
			})
			.finally(() => {
				if (!cancelled) setLoadingDraft(false);
			});
	});

	createEffect(() => {
		const loadedId = loadedDraftMailboxId();
		if (!loadedId) return;
		if (mailbox.selectedMailbox?.id === loadedId) return;

		const draftMailbox = mailbox.mailboxes.find((item) => item.id === loadedId);
		if (draftMailbox) mailbox.setSelectedMailbox(draftMailbox);
	});

	createEffect(() => {
		const from = loadedDraftFrom();
		if (!from || !senderAddresses().includes(from)) return;
		setSelectedFrom(from);
	});

	createEffect(
		on(
			[
				loadingDraft,
				() => mailbox.selectedMailbox?.id,
				() => mailbox.selectedMailbox?.signature,
			],
			() => {
				if (loadingDraft()) return;
				const nextSignature = mailbox.selectedMailbox?.signature ?? "";
				const previous = previousSignature;
				setHtml((current) =>
					applyMailboxSignatureHtml(current, previous, nextSignature),
				);
				previousSignature = nextSignature;
			},
		),
	);

	// Autosave the draft shortly after the last edit.
	createEffect(() => {
		const recipientsTo = to();
		const recipientsCc = cc();
		const recipientsBcc = bcc();
		const currentSubject = subject();
		const currentHtml = html();
		const currentQuoted = quotedHtml();
		const currentThreading = threading();
		const currentDraftId = draftId();
		const from = fromAddr();
		const selectedId = mailbox.selectedMailbox?.id ?? null;
		const signature = mailbox.selectedMailbox?.signature?.trim() ?? "";
		const bodyContent = htmlToPlainText(currentHtml).trim();
		const signatureOnly = bodyContent === signature;
		const hasContent =
			recipientsTo.length > 0 ||
			recipientsCc.length > 0 ||
			recipientsBcc.length > 0 ||
			currentSubject.trim() ||
			currentQuoted ||
			(bodyContent && !signatureOnly);
		if (!from || !hasContent || loadingDraft()) return;
		if (saveTimer) clearTimeout(saveTimer);

		const generation = draftGeneration;
		saveTimer = setTimeout(async () => {
			const payload: DraftInput = {
				mailbox_id: selectedId,
				from,
				to: recipientsToHeader(recipientsTo),
				cc: recipientsToHeader(recipientsCc),
				bcc: recipientsToHeader(recipientsBcc),
				subject: currentSubject,
				html: joinQuotedHtml(currentHtml, currentQuoted),
				text: htmlToPlainText(joinQuotedHtml(currentHtml, currentQuoted)),
				in_reply_to: currentThreading?.inReplyTo ?? null,
				references_header: currentThreading?.references ?? null,
				thread_id: currentThreading?.threadId ?? null,
			};
			try {
				const savedId = await saveDraft(payload, currentDraftId);
				if (generation !== draftGeneration) {
					void deleteDraft(savedId);
					return;
				}
				setDraftId(savedId);
			} catch {
				// The composer keeps working; the next edit retries the save.
			}
		}, 900);

		onCleanup(() => {
			if (saveTimer) clearTimeout(saveTimer);
		});
	});

	function resetForm() {
		setDraftId(null);
		setTo([]);
		setCc([]);
		setBcc([]);
		setShowCc(false);
		setShowBcc(false);
		setThreading(null);
		setStoredAttachments([]);
		setSubject("");
		setHtml(
			applyMailboxSignatureHtml("", "", mailbox.selectedMailbox?.signature),
		);
		setQuotedHtml(null);
		setAttachments([]);
		setScheduledAt(null);
	}

	async function onSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (to().length === 0) {
			setToast({ type: "error", message: t("compose.error.noRecipient") });
			return;
		}
		// Complete a bare mailbox name one last time, in case it was committed
		// before the sender (and so the domain) was known.
		const domain = recipientDomain();
		const resolvedTo = to().map((entry) =>
			completeRecipientEntry(entry, domain),
		);
		const resolvedCc = cc().map((entry) =>
			completeRecipientEntry(entry, domain),
		);
		const resolvedBcc = bcc().map((entry) =>
			completeRecipientEntry(entry, domain),
		);
		const invalid = [...resolvedTo, ...resolvedCc, ...resolvedBcc].find(
			(entry) => !isValidRecipient(entry),
		);
		if (invalid) {
			setToast({
				type: "error",
				message: t("compose.error.invalidAddress", { address: invalid }),
			});
			return;
		}
		if (!hasMeaningfulHtml(html()) && !quotedHtml()) {
			setToast({ type: "error", message: t("compose.error.emptyBody") });
			return;
		}
		setLoading(true);
		const fullHtml = joinQuotedHtml(html(), quotedHtml());
		let wasScheduled = false;
		const sendDraft: DraftInput = {
			mailbox_id: mailbox.selectedMailbox?.id ?? null,
			from: fromAddr(),
			to: recipientsToHeader(resolvedTo),
			cc: recipientsToHeader(resolvedCc),
			bcc: recipientsToHeader(resolvedBcc),
			subject: subject(),
			text: htmlToPlainText(fullHtml),
			html: fullHtml,
			in_reply_to: threading()?.inReplyTo ?? null,
			references_header: threading()?.references ?? null,
			thread_id: threading()?.threadId ?? null,
		};
		try {
			// Pending files must reach the server before the message goes out.
			let attachedDraftId = draftId();
			if (attachments().length > 0) {
				if (!attachedDraftId) {
					attachedDraftId = await saveDraft(sendDraft);
					setDraftId(attachedDraftId);
				}
				await uploadDraftAttachments(
					attachedDraftId,
					attachments().map((item) => item.file),
				);
				setAttachments([]);
			}
			const outcome = await sendMessage({
				from: fromAddr(),
				to: resolvedTo,
				cc: resolvedCc,
				bcc: resolvedBcc,
				subject: subject(),
				text: htmlToPlainText(fullHtml),
				html: fullHtml,
				draftId: attachedDraftId,
				inReplyTo: threading()?.inReplyTo ?? null,
				references: threading()?.references ?? null,
				scheduledAt: scheduledAt()?.toISOString() ?? null,
			});
			wasScheduled = outcome.scheduled === true;
		} catch {
			setLoading(false);
			setToast({ type: "error", message: t("compose.error.sendFailed") });
			return;
		}
		setLoading(false);
		resetForm();
		setToast({
			type: "success",
			message: wasScheduled ? t("compose.scheduled") : t("compose.sent"),
		});
		window.dispatchEvent(new Event("copod:messages-changed"));
	}

	async function deleteDraftAndClose() {
		if (saveTimer) clearTimeout(saveTimer);
		draftGeneration += 1;
		setDeletingDraft(true);

		const id = draftId();
		if (id) {
			try {
				await deleteDraft(id);
			} catch {
				setDeletingDraft(false);
				setToast({ type: "error", message: t("compose.error.deleteDraft") });
				return;
			}
		}

		resetForm();
		window.dispatchEvent(new Event("copod:messages-changed"));

		if (props.onClose) {
			props.onClose();
			return;
		}
		setDeletingDraft(false);
		navigate("/inbox");
	}

	async function removeStoredAttachment(attachmentId: string) {
		const id = draftId();
		if (!id) return;
		try {
			const remaining = await removeDraftAttachment(id, attachmentId);
			setStoredAttachments(
				remaining.map((attachment) => ({
					id: String(attachment.index),
					filename: attachment.filename ?? "attachment",
					size: attachment.size_bytes,
					type: attachment.content_type ?? "application/octet-stream",
					disposition: "attachment" as const,
				})),
			);
		} catch {
			setToast({ type: "error", message: t("compose.error.removeAttachment") });
		}
	}

	function addAttachments(files: FileList | null) {
		if (!files) return;
		const nextFiles = Array.from(files);
		const policy = attachmentPolicy();
		const nextCount =
			storedAttachments().length + attachments().length + nextFiles.length;
		const totalSize =
			storedAttachments().reduce((total, item) => total + item.size, 0) +
			[
				...attachments().map((attachment) => attachment.file),
				...nextFiles,
			].reduce((total, file) => total + file.size, 0);

		if (nextCount > 10) {
			setToast({ type: "error", message: t("compose.error.maxAttachments") });
			return;
		}
		if (nextFiles.some((file) => file.size > policy.maxMb * 1_000_000)) {
			setToast({
				type: "error",
				message: t("compose.error.attachmentSize", { max: policy.maxMb }),
			});
			return;
		}
		if (totalSize > policy.maxMb * 1_000_000) {
			setToast({
				type: "error",
				message: t("compose.error.totalSize", { max: policy.maxMb }),
			});
			return;
		}

		setAttachments((current) => [
			...current,
			...nextFiles.map((file) => ({ id: crypto.randomUUID(), file })),
		]);
		if (attachmentInput) attachmentInput.value = "";
	}

	function onFileDragEnter(event: DragEvent) {
		if (!event.dataTransfer?.types.includes("Files")) return;
		fileDragDepth += 1;
		if (!loading() && !loadingDraft()) setDraggingFiles(true);
	}

	function onFileDragOver(event: DragEvent) {
		if (!event.dataTransfer?.types.includes("Files")) return;
		event.preventDefault();
		event.dataTransfer.dropEffect =
			loading() || loadingDraft() ? "none" : "copy";
	}

	function onFileDragLeave(event: DragEvent) {
		if (!event.dataTransfer?.types.includes("Files")) return;
		fileDragDepth = Math.max(0, fileDragDepth - 1);
		if (fileDragDepth === 0) setDraggingFiles(false);
	}

	function onFileDrop(event: DragEvent) {
		if (!event.dataTransfer?.types.includes("Files")) return;
		event.preventDefault();
		fileDragDepth = 0;
		setDraggingFiles(false);
		if (!loading() && !loadingDraft()) addAttachments(event.dataTransfer.files);
	}

	function selectSender(value: string) {
		const option = senderOptions().find(
			(item) => `${item.mailbox.id}|${item.address}` === value,
		);
		if (!option) return;
		setSelectedFrom(option.address);
		if (mailbox.selectedMailbox?.id !== option.mailbox.id)
			mailbox.setSelectedMailbox(option.mailbox);
	}

	const sizeWarning = () =>
		[
			...attachments().map((item) => item.file.size),
			...storedAttachments().map((item) => item.size),
		].some((size) => size > attachmentPolicy().warnThresholdBytes);

	const attachmentContent = (
		<Show when={attachments().length > 0 || storedAttachments().length > 0}>
			<div>
				<div class="flex min-w-0 flex-nowrap gap-2 overflow-x-auto overflow-y-hidden px-3 py-2">
					<For each={storedAttachments()}>
						{(attachment) => (
							<div class={attachmentChip} title={t("compose.carriedOver")}>
								<FileText class="h-4 w-4 shrink-0 text-neutral-500" />
								<span class="max-w-48 truncate">{attachment.filename}</span>
								<span class="text-xs text-neutral-400">
									{formatAttachmentSize(attachment.size)}
								</span>
								<button
									type="button"
									onClick={() => void removeStoredAttachment(attachment.id)}
									class={chipRemove}
								>
									<X class="h-3.5 w-3.5" />
									<span class="sr-only">{t("compose.removeAttachment")}</span>
								</button>
							</div>
						)}
					</For>
					<For each={attachments()}>
						{(attachment) => (
							<div class={attachmentChip}>
								<FileText class="h-4 w-4 shrink-0 text-neutral-500" />
								<span class="max-w-48 truncate font-medium">
									{attachment.file.name}
								</span>
								<span class="text-xs text-neutral-400">
									{formatAttachmentSize(attachment.file.size)}
								</span>
								<button
									type="button"
									onClick={() =>
										setAttachments((current) =>
											current.filter((item) => item.id !== attachment.id),
										)
									}
									class={chipRemove}
								>
									<X class="h-3.5 w-3.5" />
									<span class="sr-only">{t("compose.removeAttachment")}</span>
								</button>
							</div>
						)}
					</For>
				</div>
				<Show when={sizeWarning()}>
					<p class="px-3 pb-2 text-xs text-amber-700">
						{t("compose.sizeWarning", { max: attachmentPolicy().maxMb })}
					</p>
				</Show>
			</div>
		</Show>
	);

	const frameClass = () =>
		mode() === "popup"
			? minimized()
				? "fixed bottom-0 right-8 z-40 flex h-9 w-[min(260px,calc(100vw-32px))] flex-col overflow-hidden rounded-t-lg border border-neutral-200 bg-white shadow-2xl"
				: modalMode()
					? "fixed left-1/2 top-1/2 z-50 flex h-[86vh] w-[min(860px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-lg bg-white shadow-2xl"
					: "fixed bottom-0 right-8 z-40 flex h-[min(520px,calc(100vh-88px))] w-[min(560px,calc(100vw-32px))] flex-col overflow-hidden rounded-t-lg border border-neutral-200 bg-white shadow-2xl"
			: "relative flex h-full min-h-[720px] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm";
	const isReply = () => !!threading()?.inReplyTo;
	const isForward = () => !isReply() && /^fwd?:/i.test(subject());
	const title = () =>
		loadingDraft()
			? t("compose.title.loading")
			: isReply()
				? t("compose.title.reply")
				: isForward()
					? t("compose.title.forward")
					: draftId()
						? t("compose.title.saved")
						: t("compose.title.new");
	const dialogOpen = () => modalMode() && !minimized();
	const toggleLabel = "rounded px-1 hover:text-neutral-800";

	return (
		<>
			<Show when={mode() === "popup" && dialogOpen()}>
				<div class="fixed inset-0 z-40 bg-neutral-950/65" aria-hidden="true" />
			</Show>
			<Show when={toast()}>
				{(current) => (
					<div
						class={cn(
							"fixed right-6 top-6 z-[60] rounded-lg px-4 py-3 text-sm font-medium shadow-lg",
							current().type === "success"
								? "bg-green-600 text-white"
								: "bg-red-600 text-white",
						)}
					>
						{current().message}
					</div>
				)}
			</Show>
			<form
				onSubmit={onSubmit}
				class={frameClass()}
				role={dialogOpen() ? "dialog" : undefined}
				aria-modal={dialogOpen() || undefined}
				aria-label={dialogOpen() ? t("compose.dialogLabel") : undefined}
				onKeyDown={(event) => {
					if (dialogOpen() && event.key === "Escape") {
						event.preventDefault();
						setModalMode(false);
					}
				}}
				on:dragenter={{
					capture: true,
					handleEvent: (event: DragEvent) => {
						if (!minimized()) onFileDragEnter(event);
					},
				}}
				on:dragover={{
					capture: true,
					handleEvent: (event: DragEvent) => {
						if (!minimized()) onFileDragOver(event);
					},
				}}
				on:dragleave={{
					capture: true,
					handleEvent: (event: DragEvent) => {
						if (!minimized()) onFileDragLeave(event);
					},
				}}
				on:drop={{
					capture: true,
					handleEvent: (event: DragEvent) => {
						if (!minimized()) onFileDrop(event);
					},
				}}
			>
				<Show when={draggingFiles() && !minimized()}>
					<div
						class="pointer-events-none absolute inset-0 z-30 flex items-center justify-center border-2 border-dashed border-blue-400 bg-blue-50/90 text-sm font-medium text-blue-700"
						aria-hidden="true"
					>
						{t("compose.dropFiles")}
					</div>
				</Show>
				<div class="flex h-9 shrink-0 items-center justify-between bg-neutral-800 text-white dark:bg-neutral-100 px-4 text-sm font-medium">
					<span class="flex min-w-0 items-center gap-2 truncate  dark:text-neutral-900">
						<Show when={isReply()}>
							<Reply class="h-3.5 w-3.5 text-neutral-300" />
						</Show>
						<Show when={isForward()}>
							<Forward class="h-3.5 w-3.5 text-neutral-300" />
						</Show>
						{title()}
					</span>
					<Show when={mode() === "popup"}>
						<div class="flex shrink-0 items-center gap-3 text-neutral-300">
							<button
								type="button"
								onClick={() => {
									setMinimized((current) => !current);
									setDraggingFiles(false);
								}}
								aria-label={
									minimized() ? t("compose.restore") : t("compose.minimize")
								}
								title={
									minimized() ? t("compose.restore") : t("compose.minimize")
								}
								class={headerButton}
							>
								<Show when={minimized()} fallback={<Minus class="h-4 w-4" />}>
									<ChevronUp class="h-4 w-4" />
								</Show>
							</button>
							<button
								type="button"
								onClick={() => {
									if (minimized()) setMinimized(false);
									setModalMode((current) => !current);
								}}
								aria-label={
									modalMode()
										? t("compose.restoreFloating")
										: t("compose.openModal")
								}
								title={
									modalMode()
										? t("compose.restoreFloating")
										: t("compose.openModal")
								}
								class={headerButton}
							>
								<Show
									when={modalMode()}
									fallback={<Maximize2 class="h-4 w-4" />}
								>
									<Minimize2 class="h-4 w-4" />
								</Show>
							</button>
							<button
								type="button"
								onClick={() => props.onClose?.()}
								aria-label={t("compose.close")}
								class={headerButton}
							>
								<X class="h-4 w-4" />
							</button>
						</div>
					</Show>
				</div>
				<div
					class={cn("flex min-h-0 flex-1 flex-col", minimized() && "hidden")}
				>
					<div class="border-b border-neutral-100 px-4 py-1 flex flex-row items-center">
						<Label
							for={`${mode()}-from`}
							class="min-w-12 shrink-0 whitespace-nowrap text-sm text-neutral-500"
						>
							{t("compose.from")}
						</Label>
						<Select
							id={`${mode()}-from`}
							onChange={(event) => selectSender(event.currentTarget.value)}
							required
							disabled={loadingDraft() || senderOptions().length === 0}
							class="h-8 px-0 py-1 text-sm shadow-none focus-visible:ring-0"
							containerClass="border-0 flex-1"
						>
							<Show when={senderOptions().length === 0}>
								<option value="">{t("compose.selectMailboxFirst")}</option>
							</Show>
							<For each={senderOptions()}>
								{(option) => (
									<option
										value={`${option.mailbox.id}|${option.address}`}
										selected={
											mailbox.selectedMailbox?.id === option.mailbox.id &&
											selectedFrom() === option.address
										}
									>
										{option.address}
									</option>
								)}
							</For>
						</Select>
					</div>
					<RecipientInput
						id={`${mode()}-to`}
						label={t("compose.to")}
						value={to()}
						onChange={setTo}
						placeholder={t("compose.toPlaceholder")}
						defaultDomain={recipientDomain()}
						required
						disabled={loadingDraft()}
						trailing={
							<>
								<Show when={!showCc()}>
									<button
										type="button"
										class={toggleLabel}
										onClick={() => setShowCc(true)}
									>
										{t("compose.cc")}
									</button>
								</Show>
								<Show when={!showBcc()}>
									<button
										type="button"
										class={toggleLabel}
										onClick={() => setShowBcc(true)}
									>
										{t("compose.bcc")}
									</button>
								</Show>
							</>
						}
					/>
					<Show when={showCc()}>
						<RecipientInput
							id={`${mode()}-cc`}
							label={t("compose.cc")}
							value={cc()}
							onChange={setCc}
							placeholder={t("compose.ccPlaceholder")}
							defaultDomain={recipientDomain()}
							disabled={loadingDraft()}
							autoFocus={!loadingDraft() && cc().length === 0}
						/>
					</Show>
					<Show when={showBcc()}>
						<RecipientInput
							id={`${mode()}-bcc`}
							label={t("compose.bcc")}
							value={bcc()}
							onChange={setBcc}
							placeholder={t("compose.bccPlaceholder")}
							defaultDomain={recipientDomain()}
							disabled={loadingDraft()}
							autoFocus={!loadingDraft() && bcc().length === 0}
						/>
					</Show>
					<div class="border-b border-neutral-100 px-4 py-1">
						<Label for={`${mode()}-subject`} class="sr-only">
							{t("compose.subject")}
						</Label>
						<Input
							id={`${mode()}-subject`}
							value={subject()}
							onInput={(event) => setSubject(event.currentTarget.value)}
							placeholder={t("compose.subject")}
							required
							disabled={loadingDraft()}
							class="h-8 border-0 px-0 py-1 shadow-none focus-visible:ring-0"
						/>
					</div>
					<Label for={`${mode()}-text`} class="sr-only">
						{t("compose.body")}
					</Label>
					<RichTextEditor
						id={`${mode()}-text`}
						value={html()}
						onChange={setHtml}
						quotedHtml={quotedHtml()}
						disabled={loadingDraft()}
						placeholder={t("compose.bodyPlaceholder")}
						footerContent={attachmentContent}
						toolbarStart={
							<div class="flex items-center">
								<Button
									type="submit"
									size="sm"
									disabled={loading() || loadingDraft() || !fromAddr()}
									class="rounded-r-none px-4"
								>
									{loading()
										? t("compose.preparing")
										: scheduledAt()
											? t("compose.schedule")
											: t("compose.send")}
								</Button>
								<ScheduleSendMenu
									disabled={loading() || loadingDraft() || !fromAddr()}
									value={scheduledAt()}
									onChange={setScheduledAt}
									mailboxId={mailbox.selectedMailbox?.id}
									from={fromAddr()}
									onApplyTemplate={({
										title: templateTitle,
										html: templateHtml,
									}) => {
										setSubject((current) =>
											current.trim() ? current : templateTitle,
										);
										setHtml((current) =>
											hasMeaningfulHtml(current)
												? `${current}${templateHtml}`
												: templateHtml,
										);
									}}
								/>
							</div>
						}
						toolbarEnd={
							<>
								<Input
									ref={attachmentInput}
									type="file"
									multiple
									class="hidden"
									onChange={(event) =>
										addAttachments(event.currentTarget.files)
									}
								/>
								<Tooltip
									label={t("compose.attachTooltip", {
										max: attachmentPolicy().maxMb,
									})}
								>
									<button
										type="button"
										aria-label={t("compose.attachFiles")}
										onClick={() => attachmentInput?.click()}
										disabled={loading() || loadingDraft()}
										class="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 disabled:pointer-events-none disabled:opacity-50"
									>
										<Paperclip class="h-4 w-4" />
									</button>
								</Tooltip>
								<span class="flex-1" />
								<Tooltip label={t("compose.deleteDraft")}>
									<button
										type="button"
										aria-label={t("compose.deleteDraft")}
										onClick={() => void deleteDraftAndClose()}
										disabled={loading() || loadingDraft() || deletingDraft()}
										class="rounded-md p-1.5 text-neutral-500 hover:bg-red-50 hover:text-red-600 disabled:pointer-events-none disabled:opacity-50"
									>
										<Trash2 class="h-4 w-4" />
									</button>
								</Tooltip>
							</>
						}
					/>
				</div>
			</form>
		</>
	);
}
