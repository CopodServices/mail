import {
	type Accessor,
	createComputed,
	createEffect,
	createMemo,
	createSignal,
	on,
	onCleanup,
	untrack,
} from "solid-js";
import { enterMessageRows } from "@/lib/motion";
import type {
	Message,
	MessageFilterOptions,
	MessageFolder,
	MessageListResponse,
} from "./types";
import {
	clearMessageCountsCache,
	clearMessageListCache,
	fetchMessageList,
	getMessageQueryParams,
	keepUnchangedMessages,
	recallMessageList,
	rememberMessageList,
} from "./utils";

const REFRESH_DEBOUNCE_MS = 150;

/**
 * The cursors of the pages visited in each list, by list key. Opening a message
 * swaps the full-width list for the split view's list column, which mounts a
 * fresh hook; without this the new one would start on the first page again.
 * Kept in memory for the session, so a reload starts over.
 */
const visitedPages = new Map<string, Array<string | null>>();

/**
 * One folder's messages, paged with the API's keyset cursor. The hook keeps the
 * cursors of the pages already visited, so Previous walks back through what was
 * read and Next follows the cursor the last page returned.
 *
 * The arguments are accessors so the list follows the route and the filters;
 * the result's fields are getters, read them where they are used.
 */
export function useMessages(
	folder: Accessor<MessageFolder>,
	mailboxId: Accessor<string | null | undefined>,
	filters: Accessor<MessageFilterOptions | undefined>,
	enabled: Accessor<boolean> = () => true,
	folderId: Accessor<string | null | undefined> = () => undefined,
) {
	// Anything but the cursor identifies the list: a change to it starts over.
	const listKey = createMemo(() =>
		getMessageQueryParams(
			folder(),
			mailboxId(),
			{ ...filters(), cursor: null },
			folderId(),
		).toString(),
	);
	// The cursor each visited page was opened with; the first page has none. A
	// list already visited this session reopens on the page it was left on.
	const [cursors, setCursors] = createSignal<Array<string | null>>(
		visitedPages.get(untrack(listKey)) ?? [null],
	);
	const cursor = () => cursors()[cursors().length - 1] ?? null;
	const queryParams = (pageCursor: string | null) =>
		getMessageQueryParams(
			folder(),
			mailboxId(),
			{ ...filters(), cursor: pageCursor },
			folderId(),
		);
	// Opening or closing a message mounts another copy of the list; it starts
	// from what the last one showed rather than from an empty page.
	const initial = untrack(() =>
		recallMessageList(queryParams(cursor()).toString()),
	);
	const [messages, setMessages] = createSignal<Message[]>(
		initial?.messages ?? [],
	);
	const [isLoading, setIsLoading] = createSignal(!initial);
	const [total, setTotal] = createSignal(initial?.total ?? 0);
	const [limit, setLimit] = createSignal(
		initial?.limit ?? untrack(filters)?.limit ?? 25,
	);
	const [nextCursor, setNextCursor] = createSignal<string | null>(
		initial?.nextCursor ?? null,
	);
	function showPages(pages: Array<string | null>) {
		visitedPages.set(untrack(listKey), pages);
		setCursors(pages);
	}

	// A computation, not an effect: it must reset the cursors before the load
	// below reads them, or the new list would be fetched with the old cursor.
	createComputed(
		on(
			listKey,
			(key) => {
				setCursors(visitedPages.get(key) ?? [null]);
				setNextCursor(null);
			},
			{ defer: true },
		),
	);

	createEffect(() => {
		if (!enabled()) return;
		listKey();
		const currentCursor = cursor();
		let cancelled = false;
		let refreshTimer: number | null = null;
		let requestNumber = 0;
		function show(data: MessageListResponse) {
			setMessages((current) =>
				keepUnchangedMessages(current, data.messages ?? []),
			);
			setTotal(data.total ?? 0);
			setLimit(data.limit ?? untrack(filters)?.limit ?? 25);
			setNextCursor(data.nextCursor ?? null);
		}
		async function loadMessages(force = false, showLoading = false) {
			const currentRequest = ++requestNumber;
			if (showLoading) setIsLoading(true);
			try {
				const params = untrack(() => queryParams(currentCursor));
				const data = await fetchMessageList(params, force);
				if (!cancelled && currentRequest === requestNumber) {
					rememberMessageList(params.toString(), data);
					// Mail arriving in a list already on screen slides in.
					const known = new Set(untrack(messages).map((message) => message.id));
					show(data);
					if (force && known.size > 0)
						enterMessageRows(
							(data.messages ?? [])
								.filter((message) => !known.has(message.id))
								.flatMap((message) => message.threadMessageIds ?? [message.id]),
						);
				}
			} finally {
				if (!cancelled && currentRequest === requestNumber) setIsLoading(false);
			}
		}

		const snapshot = untrack(() =>
			recallMessageList(queryParams(currentCursor).toString()),
		);
		if (snapshot) {
			show(snapshot);
			setIsLoading(false);
		}
		void loadMessages(false, !snapshot);
		function onMessagesChanged() {
			clearMessageListCache();
			clearMessageCountsCache();
			if (document.visibilityState !== "visible") return;
			if (refreshTimer) window.clearTimeout(refreshTimer);
			refreshTimer = window.setTimeout(() => {
				refreshTimer = null;
				void loadMessages(true);
			}, REFRESH_DEBOUNCE_MS);
		}
		window.addEventListener("copod:messages-changed", onMessagesChanged);

		onCleanup(() => {
			cancelled = true;
			window.removeEventListener("copod:messages-changed", onMessagesChanged);
			if (refreshTimer) window.clearTimeout(refreshTimer);
		});
	});

	return {
		get messages() {
			return messages();
		},
		get unreadCount() {
			return messages().filter(
				(message) => message.direction === "inbound" && !message.read,
			).length;
		},
		get isLoading() {
			return isLoading();
		},
		get total() {
			return total();
		},
		get limit() {
			return limit();
		},
		/** Zero-based index of the page on screen, for the range label. */
		get pageIndex() {
			return cursors().length - 1;
		},
		get hasNext() {
			return nextCursor() !== null;
		},
		get hasPrevious() {
			return cursors().length > 1;
		},
		nextPage: () => {
			const next = nextCursor();
			if (next) showPages([...untrack(cursors), next]);
		},
		previousPage: () => {
			const current = untrack(cursors);
			if (current.length > 1) showPages(current.slice(0, -1));
		},
		updateMessages: setMessages,
	};
}
