import { A } from "@solidjs/router";
import clsx from "clsx";
import {
	Archive,
	ChevronLeft,
	ChevronRight,
	ListFilter,
	Mail,
	MailOpen,
	Star,
	Trash2,
} from "lucide-solid";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	on,
	onCleanup,
	onMount,
	Show,
} from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { useMailSearch } from "@/components/mail-search/mail-search-context";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { VerifiedBadge } from "@/components/messages/verified-badge";
import { useIsMobile } from "@/components/sidebar-mobile-utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Tooltip } from "@/components/ui/tooltip";
import type { Message } from "@/hooks/types";
import { useMessageCounts } from "@/hooks/use-message-counts";
import { useMessages } from "@/hooks/use-messages";
import { markMessagesReadInCaches } from "@/hooks/utils";
import type { BulkMessageAction, PermanentDeleteFolder } from "@/lib/api/types";
import { messageHref } from "@/lib/mail-routes";
import { setMessageDragData } from "@/lib/messages/drag-utils";
import {
	getEmptyFolderConfirmText,
	getEmptyFolderLabel,
	getPermanentDeleteConfirmText,
	getPermanentDeleteFolderLabel,
	supportsPermanentDelete,
} from "@/lib/messages/permanent-delete-utils";
import { playEnter } from "@/lib/motion";
import { formatFolderTitle, setListTitle } from "@/lib/page-title";
import { toastAction } from "@/lib/toast";
import { BulkMessageToolbar } from "./bulk-message-toolbar";
import { MessageContextMenu } from "./message-context-menu";
import { MessageListRowActions } from "./message-list-row-actions";
import {
	dispatchMessageCountsDelta,
	toggleMessageStar,
} from "./message-list-row-actions-utils";
import {
	MessageNavigationProgress,
	useMessageNavigation,
} from "./message-navigation";
import { MessageStateChips } from "./message-state-chips";
import { formatScheduledSendTime } from "./scheduled-send-utils";
import { SwipeableRow } from "./swipeable-row";
import type {
	MessageFolderPageProps,
	MessageListRowProps,
	RowMessageAction,
} from "./types";
import { useConversationView } from "./use-conversation-view";
import {
	emptyMessageFolder,
	formatMessageListTimestamp,
	getMessageParty,
	getMessagePartyClassName,
	getMessagePreview,
	getPageRange,
	isMessageListRowUnread,
	runBulkMessageAction,
} from "./utils";

const pageSize = 25;
/** Where each list was scrolled to, so returning to it does not jump to the top. */
const scrollPositions = new Map<string, number>();

function MessageListRow(props: MessageListRowProps) {
	const { t } = useLanguage();
	const [read, setRead] = createSignal(props.message.read);
	const [threadUnread, setThreadUnread] = createSignal(
		props.message.threadUnread,
	);
	const [starred, setStarred] = createSignal(props.message.starred);
	createEffect(
		on(
			() => props.message.read,
			(value) => setRead(value),
		),
	);
	createEffect(
		on(
			() => props.message.threadUnread,
			(value) => setThreadUnread(value),
		),
	);
	createEffect(
		on(
			() => props.message.starred,
			(value) => setStarred(value),
		),
	);
	const rowMessage = createMemo(() => ({
		...props.message,
		read: read(),
		starred: starred(),
		threadUnread: threadUnread(),
	}));
	const unread = () => isMessageListRowUnread(rowMessage());
	const compact = () => props.compact ?? false;
	const active = () => props.active ?? false;
	// A custom folder is not the Inbox, whatever folder name it borrows.
	const inInbox = () =>
		!props.config.folderId && props.config.folder === "inbox";
	const draggable = () => inInbox() && props.message.direction === "inbound";
	const party = () =>
		getMessageParty(
			rowMessage(),
			props.config.folder,
			props.currentAccountName,
			t,
		);
	const preview = () => getMessagePreview(rowMessage(), props.config.folder, t);
	const href = () => messageHref(props.config.hrefPrefix, props.message.id);
	const navigation = useMessageNavigation(href, rowMessage);
	const countsFolder = () => props.config.folderId ?? props.config.folder;

	async function runRowAction(action: RowMessageAction) {
		const previousRead = read();
		const previousThreadUnread = threadUnread();
		const unreadDelta = action === "read" ? -1 : action === "unread" ? 1 : 0;
		if (action === "read") setRead(true);
		if (action === "unread") setRead(false);
		// Grouped rows derive their unread styling from the thread count, so it must change with the row.
		if (props.message.threadMessageIds) {
			if (action === "read") setThreadUnread(0);
			if (action === "unread")
				setThreadUnread(props.message.threadMessageIds.length);
		}
		if (unreadDelta)
			dispatchMessageCountsDelta({
				folder: countsFolder(),
				unreadDelta,
			});
		try {
			await props.onMessageAction(props.message.id, action);
			toastAction(action, [props.message.id]);
		} catch (error) {
			if (action === "read" || action === "unread") {
				setRead(previousRead);
				setThreadUnread(previousThreadUnread);
				if (unreadDelta)
					dispatchMessageCountsDelta({
						folder: countsFolder(),
						unreadDelta: -unreadDelta,
					});
			}
			throw error;
		}
	}

	const swipeable = () =>
		compact() &&
		(inInbox() || props.config.folder === "snoozed") &&
		props.message.direction === "inbound";

	function onMessageNavigate(event: MouseEvent) {
		const wasRead = read();
		if (
			!wasRead &&
			!event.metaKey &&
			!event.ctrlKey &&
			!event.shiftKey &&
			!event.altKey
		) {
			const previousThreadUnread = threadUnread();
			setRead(true);
			if (previousThreadUnread !== undefined)
				setThreadUnread(Math.max(0, previousThreadUnread - 1));
			if (props.message.direction === "inbound")
				dispatchMessageCountsDelta({
					folder: countsFolder(),
					unreadDelta: -1,
				});
			// The list opening beside the message shows it read straight away.
			markMessagesReadInCaches([props.message.id], true);
			void runBulkMessageAction([props.message.id], "read", false).catch(() => {
				markMessagesReadInCaches([props.message.id], false);
				setRead(false);
				setThreadUnread(previousThreadUnread);
				if (props.message.direction === "inbound")
					dispatchMessageCountsDelta({
						folder: countsFolder(),
						unreadDelta: 1,
					});
			});
		}
		navigation.onNavigate(event, !wasRead);
	}

	const rowIds = () =>
		(props.message.threadMessageIds ?? [props.message.id]).join(" ");

	const compactRow = () => (
		<div
			data-message-row={rowIds()}
			class={`group grid grid-cols-[20px_minmax(0,1fr)] gap-3 border-l-2 px-4 py-3 transition-colors ${
				active()
					? "border-l-blue-600 bg-blue-50"
					: props.selected
						? "border-l-transparent bg-neutral-50"
						: "border-l-transparent hover:bg-neutral-50"
			} ${draggable() ? "cursor-grab active:cursor-grabbing" : ""}`}
			draggable={draggable()}
			onDragStart={(event) => {
				if (!draggable() || !event.dataTransfer) return;
				setMessageDragData(event.dataTransfer, {
					messageIds: props.dragMessageIds,
				});
			}}
		>
			<MessageNavigationProgress progress={navigation.progress} />
			<Checkbox
				checked={props.selected}
				onChange={(event) =>
					props.onSelectedChange(props.message.id, event.currentTarget.checked)
				}
				class="mt-1 h-4 w-4 rounded border-neutral-300"
				aria-label={t("list.selectFrom", { sender: party() })}
			/>
			<A
				href={href()}
				onClick={
					props.config.folder === "drafts" ? undefined : onMessageNavigate
				}
				class="min-w-0"
			>
				<span class="flex items-baseline justify-between gap-3">
					<span
						class={clsx(
							unread() && "font-semibold",
							getMessagePartyClassName(rowMessage(), props.config.folder),
						)}
					>
						{party()}
						<Show
							when={
								props.message.verifiedSender &&
								(props.message.threadCount ?? 1) === 1
							}
						>
							<VerifiedBadge address={props.message.fromAddr} class="ml-1" />
						</Show>

						<Show when={(props.message.threadCount ?? 1) > 1}>
							<span class="ml-2 text-xs font-normal text-neutral-500">
								{props.message.threadCount}
							</span>
						</Show>
					</span>
					<span
						class={clsx(
							unread() ? "font-medium" : "text-neutral-400",
							"shrink-0 text-[11px]",
						)}
					>
						{props.message.scheduledAt
							? formatScheduledSendTime(props.message.scheduledAt, t)
							: formatMessageListTimestamp(props.message.createdAt)}
					</span>
				</span>
				<span
					class={`mt-1 block truncate text-sm ${
						unread() ? "font-semibold text-neutral-900" : "text-neutral-700"
					}`}
				>
					{props.message.subject ?? t("list.noSubject")}
				</span>
				<span class="mt-0.5 block truncate text-xs leading-5 text-neutral-500">
					{preview()}
				</span>
				<MessageStateChips message={rowMessage()} class="mt-1" />
			</A>
		</div>
	);

	const rowClass = () =>
		`group relative grid min-h-12 w-full transition-[background-color,box-shadow] grid-cols-[24px_32px_minmax(160px,80px)_1fr_auto] items-center gap-3 px-6 text-left text-sm hover:z-10 hover:bg-[#f2f6fc] hover:shadow-sm ${
			active() || props.selected ? "bg-blue-50" : ""
		} ${draggable() ? "cursor-grab active:cursor-grabbing" : ""}`;
	const content = () => (
		<>
			{/* Starring works everywhere: the state has to be visible in every folder. */}
			<Tooltip label={starred() ? t("list.starred") : t("list.notStarred")}>
				<Button
					type="button"
					variant="ghost"
					size="sm"
					onClick={(event) => {
						event.preventDefault();
						event.stopPropagation();
						void toggleMessageStar(props.message.id, !starred()).then((next) =>
							setStarred(next),
						);
					}}
					aria-label={starred() ? t("list.starred") : t("list.notStarred")}
				>
					<Star
						class={`h-4 w-4 ${starred() ? "fill-amber-400 text-amber-400" : "text-neutral-300"}`}
					/>
				</Button>
			</Tooltip>
			<span
				class={clsx(
					unread() && "font-semibold",
					getMessagePartyClassName(rowMessage(), props.config.folder),
				)}
			>
				{party()}
				<Show
					when={
						props.message.verifiedSender &&
						(props.message.threadCount ?? 1) === 1
					}
				>
					<VerifiedBadge address={props.message.fromAddr} class="ml-1" />
				</Show>

				<Show when={(props.message.threadCount ?? 1) > 1}>
					<span class="ml-2 text-xs text-neutral-500">
						{props.message.threadCount}
					</span>
				</Show>
			</span>
			<span class="truncate text-neutral-700">
				<span class={unread() ? "font-semibold text-neutral-900" : ""}>
					{rowMessage().subject ?? t("list.noSubject")}
				</span>
				<span class="text-neutral-500"> - {preview()}</span>
			</span>
			<span class="flex min-w-[96px] flex-col items-end gap-1">
				<time
					dateTime={props.message.createdAt}
					class={`whitespace-nowrap text-right text-xs group-hover:opacity-0 ${
						unread() ? "font-semibold text-neutral-800" : "text-neutral-500"
					}`}
				>
					{props.message.scheduledAt
						? formatScheduledSendTime(props.message.scheduledAt, t)
						: formatMessageListTimestamp(props.message.createdAt)}
				</time>
				<MessageStateChips message={rowMessage()} />
			</span>
		</>
	);

	/** A right-click covers the selection this row belongs to, or the row. */
	const runMenuAction = async (
		action: BulkMessageAction,
		folderId?: string,
	) => {
		if (props.selected && props.selectionCount > 1) {
			await props.onSelectionAction(action, folderId);
			return;
		}
		if (
			action === "read" ||
			action === "unread" ||
			action === "archive" ||
			action === "trash"
		) {
			await runRowAction(action);
			return;
		}
		await props.onMoveMessage(props.message.id, action, folderId);
		toastAction(action, [props.message.id]);
	};

	const row = () => (
		<Show
			when={!compact()}
			fallback={
				<Show when={swipeable()} fallback={compactRow()}>
					<SwipeableRow
						startAction={{
							label: read() ? t("list.markUnread") : t("list.markRead"),
							icon: read() ? Mail : MailOpen,
							class: "bg-blue-600",
							onTrigger: () =>
								void runRowAction(read() ? "unread" : "read").catch(
									() => undefined,
								),
						}}
						endAction={{
							label: t("common.archive"),
							icon: Archive,
							class: "bg-emerald-600",
							onTrigger: () =>
								void runRowAction("archive").catch(() => undefined),
						}}
					>
						{compactRow()}
					</SwipeableRow>
				</Show>
			}
		>
			<Show
				when={props.config.folder !== "drafts"}
				fallback={
					<div class={rowClass()} data-message-row={rowIds()}>
						<Checkbox
							checked={props.selected}
							onChange={(event) =>
								props.onSelectedChange(
									props.message.id,
									event.currentTarget.checked,
								)
							}
							class="h-4 w-4 rounded border-neutral-300"
							aria-label={t("list.selectMessage")}
						/>
						<A href={href()} class="contents text-left">
							{content()}
						</A>
					</div>
				}
			>
				<div
					class={rowClass()}
					data-message-row={rowIds()}
					draggable={draggable()}
					onDragStart={(event) => {
						if (!draggable() || !event.dataTransfer) return;
						setMessageDragData(event.dataTransfer, {
							messageIds: props.dragMessageIds,
						});
					}}
				>
					<MessageNavigationProgress progress={navigation.progress} />
					<Checkbox
						checked={props.selected}
						onChange={(event) =>
							props.onSelectedChange(
								props.message.id,
								event.currentTarget.checked,
							)
						}
						class="h-4 w-4 rounded border-neutral-300"
						aria-label={t("list.selectMessage")}
					/>
					<A href={href()} onClick={onMessageNavigate} class="contents">
						{content()}
					</A>
					<Show
						when={
							(inInbox() || props.config.folder === "snoozed") &&
							props.message.direction === "inbound"
						}
					>
						<MessageListRowActions
							message={rowMessage()}
							onAction={runRowAction}
						/>
					</Show>
				</div>
			</Show>
		</Show>
	);

	return (
		<MessageContextMenu
			message={rowMessage()}
			href={href()}
			folder={props.config.folderId ?? props.config.folder}
			selectionCount={props.selected ? props.selectionCount : 1}
			onAction={runMenuAction}
			onToggleStar={() =>
				void toggleMessageStar(props.message.id, !starred()).then((next) =>
					setStarred(next),
				)
			}
		>
			{row()}
		</MessageContextMenu>
	);
}

export function MessageFolderPage(props: MessageFolderPageProps) {
	const { t } = useLanguage();
	const config = () => props.config;
	const compact = () => props.compact ?? false;
	const title = () =>
		config().titleKey ? t(config().titleKey!) : config().title;
	const mailbox = useSelectedMailbox();
	const search = useMailSearch();
	const isMobile = useIsMobile();
	const [internalSelectedMessages, setInternalSelectedMessages] = createSignal<
		Array<{ id: string; read: boolean }>
	>([]);
	const [pendingBulkAction, setPendingBulkAction] = createSignal(false);
	const [emptyingFolder, setEmptyingFolder] = createSignal(false);
	const [unreadOnly, setUnreadOnly] = createSignal(false);
	const [conversationView] = useConversationView();
	const grouped = () => conversationView() && config().folder !== "drafts";
	const list = useMessages(
		() => config().folder,
		() => mailbox.selectedMailbox?.id,
		() => ({
			query: search.query,
			limit: pageSize,
			read: unreadOnly() ? "unread" : "all",
			group: grouped() ? "thread" : undefined,
		}),
		() => !mailbox.isLoading,
		() => config().folderId,
	);
	const { counts } = useMessageCounts(
		() => mailbox.selectedMailbox?.id,
		() => !mailbox.isLoading,
	);
	const headerIcons = () => config().headerIcons ?? [];
	const hasActiveFilters = () => !!search.query.trim();
	const folderCount = () =>
		config().folderId
			? counts().customFolders[config().folderId!]
			: counts().folders[config().folder];
	const titleTotal = () => folderCount()?.total ?? list.total;
	const titleUnread = () => folderCount()?.unread ?? 0;
	// A plain folder view no longer counts its rows in the list response (the
	// totals ride in on the counts above), so the range reads from the counts:
	// the unread count on the unread view, the folder total otherwise. A search
	// is filtered on the server, so its own total is the match count.
	const listTotal = () =>
		hasActiveFilters()
			? list.total
			: unreadOnly()
				? (folderCount()?.unread ?? list.total)
				: titleTotal();
	const currentAccountName = () =>
		mailbox.selectedMailbox?.displayName ?? mailbox.selectedMailbox?.localPart;
	const pageRange = () =>
		getPageRange(list.pageIndex, list.limit, list.messages.length, listTotal());
	const selectedMessages = () =>
		props.selection
			? props.selection.selectedMessages
			: internalSelectedMessages();
	const setSelectedMessages = (
		value: Parameters<typeof setInternalSelectedMessages>[0],
	) =>
		props.selection
			? props.selection.setSelectedMessages(value)
			: setInternalSelectedMessages(value);
	const selectedIds = createMemo(() =>
		selectedMessages().map((message) => message.id),
	);
	const hasUnreadSelection = () =>
		selectedMessages().some((message) => !message.read);
	const allVisibleSelected = () =>
		list.messages.length > 0 &&
		list.messages.every((message) => selectedIds().includes(message.id));
	// In conversation view a row stands for every message of its thread in this
	// folder, so actions and drags carry all of them.
	const rowMessageIds = (message: Message) =>
		message.threadMessageIds ?? [message.id];
	const expandSelectedIds = (ids: string[]) =>
		ids.flatMap((id) =>
			rowMessageIds(
				list.messages.find((message) => message.id === id) ??
					({ id } as Message),
			),
		);

	let scroller: HTMLDivElement | undefined;
	const scrollKey = () =>
		[
			mailbox.selectedMailbox?.id,
			config().folderId ?? config().folder,
			compact(),
			list.pageIndex,
		].join(":");
	let page: HTMLDivElement | undefined;
	onMount(() => {
		// The list beside a message is already on screen; only the full one enters.
		if (!compact()) playEnter(page);
		if (!scroller) return;
		scroller.scrollTop = scrollPositions.get(scrollKey()) ?? 0;
		// Beside an open message, its row has to be in view.
		const row = props.selectedMessageId
			? scroller.querySelector(`a[href*="${props.selectedMessageId}"]`)
			: null;
		if (!row) return;
		const box = scroller.getBoundingClientRect();
		const target = row.getBoundingClientRect();
		if (target.top < box.top || target.bottom > box.bottom)
			scroller.scrollTop +=
				target.top - box.top - (box.height - target.height) / 2;
	});

	createEffect(
		on(
			[
				() => search.query,
				() => mailbox.selectedMailbox?.id,
				() => config().folder,
				() => config().folderId,
				unreadOnly,
				grouped,
			],
			() => setSelectedMessages([]),
		),
	);

	createEffect(
		on(
			() => list.pageIndex,
			() => setSelectedMessages([]),
		),
	);

	createEffect(() => {
		if (mailbox.isLoading) return;
		// Drafts are counted whole: none of them is ever unread.
		setListTitle(
			formatFolderTitle(
				title(),
				config().folder === "drafts" ? titleTotal() : titleUnread(),
			),
		);
	});
	onCleanup(() => setListTitle(null));

	function updateSelectedMessage(messageId: string, selected: boolean) {
		const message = list.messages.find((item) => item.id === messageId);
		if (!message) return;

		setSelectedMessages((current) => {
			if (!selected) return current.filter((item) => item.id !== messageId);
			if (current.some((item) => item.id === messageId)) return current;
			return [
				...current,
				{ id: message.id, read: message.read && !(message.threadUnread ?? 0) },
			];
		});
	}

	function toggleAllVisible(selected: boolean) {
		const visibleIds = new Set(list.messages.map((message) => message.id));
		setSelectedMessages((current) => {
			if (!selected) {
				return current.filter((message) => !visibleIds.has(message.id));
			}

			const next = new Map(current.map((message) => [message.id, message]));
			for (const message of list.messages) {
				next.set(message.id, {
					id: message.id,
					read: message.read && !(message.threadUnread ?? 0),
				});
			}
			return Array.from(next.values());
		});
	}

	const permanentDeleteFolder = (): PermanentDeleteFolder | null => {
		const folder = config().folder;
		return !config().folderId && supportsPermanentDelete(folder)
			? folder
			: null;
	};
	async function emptyFolder() {
		const folder = permanentDeleteFolder();
		const mailboxId = mailbox.selectedMailbox?.id;
		if (!folder || !mailboxId) return;
		if (!window.confirm(getEmptyFolderConfirmText(folder, titleTotal(), t)))
			return;
		setEmptyingFolder(true);
		try {
			await emptyMessageFolder(mailboxId, folder);
			toastAction("delete");
		} catch (error) {
			console.error(error);
			window.alert(
				t("list.emptyFailed", {
					folder: getPermanentDeleteFolderLabel(folder, t),
				}),
			);
		} finally {
			setEmptyingFolder(false);
		}
	}

	async function runSelectedAction(
		action: BulkMessageAction,
		folderId?: string,
	) {
		const ids = selectedIds();
		if (ids.length === 0) return;
		if (action === "delete") {
			const expanded = expandSelectedIds(ids);
			if (!window.confirm(getPermanentDeleteConfirmText(expanded.length, t)))
				return;
		}

		setPendingBulkAction(true);
		const previousMessages = list.messages;
		const readValue =
			action === "read" ? true : action === "unread" ? false : null;
		const changedMessages =
			readValue === null
				? []
				: list.messages.filter(
						(message) => ids.includes(message.id) && message.read !== readValue,
					);
		if (readValue !== null) {
			list.updateMessages((current) =>
				current.map((message) =>
					ids.includes(message.id) ? { ...message, read: readValue } : message,
				),
			);
			setSelectedMessages((current) =>
				current.map((message) => ({ ...message, read: readValue })),
			);
			const unreadDelta = changedMessages
				.filter((message) => message.direction === "inbound")
				.reduce(
					(total, message) =>
						total +
						(readValue ? (message.read ? 0 : -1) : message.read ? 1 : 0),
					0,
				);
			if (unreadDelta)
				dispatchMessageCountsDelta({
					folder: config().folderId ?? config().folder,
					unreadDelta,
				});
		}
		try {
			await runBulkMessageAction(
				expandSelectedIds(ids),
				action,
				true,
				folderId,
			);
			toastAction(action, ids);
			setSelectedMessages([]);
		} catch (error) {
			if (readValue !== null) {
				list.updateMessages(previousMessages);
				const unreadDelta = changedMessages
					.filter((message) => message.direction === "inbound")
					.reduce(
						(total, message) =>
							total +
							(readValue ? (message.read ? 0 : 1) : message.read ? -1 : 0),
						0,
					);
				if (unreadDelta)
					dispatchMessageCountsDelta({
						folder: config().folderId ?? config().folder,
						unreadDelta,
					});
			}
			throw error;
		} finally {
			setPendingBulkAction(false);
		}
	}

	return (
		<div ref={page} class="flex h-full min-h-0 flex-col">
			<div
				class={`flex h-14 shrink-0 items-center justify-between border-b border-neutral-200 ${compact() ? "px-4" : "px-4.5 md:px-6"}`}
			>
				<div class="flex items-center gap-3 w-full">
					<Tooltip label={t("list.selectAll")}>
						<Checkbox
							checked={allVisibleSelected()}
							disabled={list.messages.length === 0}
							onChange={(event) =>
								toggleAllVisible(event.currentTarget.checked)
							}
							class="h-4 w-4 rounded border-neutral-300"
							aria-label={t("list.selectAll")}
						/>
					</Tooltip>
					<Show
						when={selectedIds().length > 0 && !compact()}
						fallback={
							<Show when={compact() || isMobile()}>
								<h1 class="truncate font-semibold text-neutral-900 pl-1">
									{title()}
								</h1>
							</Show>
						}
					>
						<BulkMessageToolbar
							selectedCount={selectedIds().length}
							hasUnreadSelection={hasUnreadSelection()}
							onAction={runSelectedAction}
							onClearSelection={() => setSelectedMessages([])}
							pending={pendingBulkAction()}
							folder={config().folderId ? undefined : config().folder}
						/>
					</Show>
				</div>
				<Show when={selectedIds().length === 0 || compact()}>
					<div class="flex items-center gap-2 text-neutral-500">
						<span class="text-xs text-neutral-500 whitespace-nowrap">
							{t("list.range", {
								start: pageRange().start,
								end: pageRange().end,
								total: pageRange().total,
							})}
						</span>
						<Tooltip label={t("list.previousPage")}>
							<Button
								variant="ghost"
								size="sm"
								disabled={!list.hasPrevious || list.isLoading}
								onClick={list.previousPage}
								aria-label={t("list.previousPage")}
							>
								<ChevronLeft class="h-4 w-4" />
							</Button>
						</Tooltip>
						<Tooltip label={t("list.nextPage")}>
							<Button
								variant="ghost"
								size="sm"
								disabled={!list.hasNext || list.isLoading}
								onClick={list.nextPage}
								aria-label={t("list.nextPage")}
							>
								<ChevronRight class="h-4 w-4" />
							</Button>
						</Tooltip>
						<Show when={config().folder === "inbox"}>
							<Tooltip
								label={
									unreadOnly()
										? t("list.showingUnread")
										: t("list.showUnreadOnly")
								}
							>
								<Button
									type="button"
									variant="ghost"
									size="sm"
									aria-label={t("list.showUnreadOnly")}
									aria-pressed={unreadOnly()}
									onClick={() => setUnreadOnly((current) => !current)}
									class={
										unreadOnly()
											? "bg-blue-100 text-blue-700 hover:bg-blue-100"
											: undefined
									}
								>
									<ListFilter class="h-4 w-4" />
								</Button>
							</Tooltip>
						</Show>
						<Show when={permanentDeleteFolder()}>
							{(folder) => (
								<Tooltip label={getEmptyFolderLabel(folder(), t)}>
									<Button
										type="button"
										variant="ghost"
										size="sm"
										aria-label={getEmptyFolderLabel(folder(), t)}
										disabled={
											emptyingFolder() || list.isLoading || listTotal() === 0
										}
										onClick={() => void emptyFolder()}
										class="gap-1.5 text-xs font-medium text-red-600 hover:text-red-700"
									>
										<Trash2 class="h-4 w-4" />
										<Show when={!compact()}>
											<span class="max-md:hidden">
												{emptyingFolder()
													? t("list.emptying")
													: getEmptyFolderLabel(folder(), t)}
											</span>
										</Show>
									</Button>
								</Tooltip>
							)}
						</Show>
						<Show when={!compact()}>
							<For each={headerIcons()}>
								{(Icon) => <Icon class="h-4 w-4" />}
							</For>
						</Show>
					</div>
				</Show>
			</div>

			<div
				ref={scroller}
				onScroll={(event) =>
					scrollPositions.set(scrollKey(), event.currentTarget.scrollTop)
				}
				class="min-h-0 flex-1 divide-y divide-neutral-100 overflow-y-auto overscroll-contain scrollbar-gutter-stable"
			>
				<For each={list.messages}>
					{(message) => (
						<MessageListRow
							message={message}
							config={config()}
							selected={selectedIds().includes(message.id)}
							active={message.id === props.selectedMessageId}
							compact={compact() || isMobile()}
							currentAccountName={currentAccountName()}
							onSelectedChange={updateSelectedMessage}
							selectionCount={selectedIds().length}
							onSelectionAction={runSelectedAction}
							onMoveMessage={(messageId, action, folderId) =>
								runBulkMessageAction(
									expandSelectedIds([messageId]),
									action,
									true,
									folderId,
								)
							}
							onMessageAction={(messageId, action) =>
								runBulkMessageAction(
									expandSelectedIds([messageId]),
									action,
									action !== "read" && action !== "unread",
								)
							}
							dragMessageIds={expandSelectedIds(
								selectedIds().includes(message.id)
									? selectedIds()
									: [message.id],
							)}
						/>
					)}
				</For>
				<Show when={!list.isLoading && list.messages.length === 0}>
					<p class="px-6 py-4 text-sm text-neutral-500">
						{hasActiveFilters()
							? t("list.noMatch")
							: config().emptyTextKey
								? t(config().emptyTextKey!)
								: config().emptyText}
					</p>
				</Show>
			</div>
		</div>
	);
}
