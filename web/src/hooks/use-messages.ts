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
import type { Message, MessageFilterOptions, MessageFolder } from "./types";
import {
	clearMessageCountsCache,
	clearMessageListCache,
	fetchMessageList,
	getMessageQueryParams,
} from "./utils";

const REFRESH_DEBOUNCE_MS = 150;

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
	const [messages, setMessages] = createSignal<Message[]>([]);
	const [isLoading, setIsLoading] = createSignal(true);
	const [total, setTotal] = createSignal(0);
	const [limit, setLimit] = createSignal(untrack(filters)?.limit ?? 25);
	// The cursor each visited page was opened with; the first page has none.
	const [cursors, setCursors] = createSignal<Array<string | null>>([null]);
	const [nextCursor, setNextCursor] = createSignal<string | null>(null);

	// Anything but the cursor identifies the list: a change to it starts over.
	const listKey = createMemo(() =>
		getMessageQueryParams(
			folder(),
			mailboxId(),
			{ ...filters(), cursor: null },
			folderId(),
		).toString(),
	);
	const cursor = () => cursors()[cursors().length - 1] ?? null;

	// A computation, not an effect: it must reset the cursors before the load
	// below reads them, or the new list would be fetched with the old cursor.
	createComputed(
		on(
			listKey,
			() => {
				setCursors([null]);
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
		async function loadMessages(force = false, showLoading = false) {
			const currentRequest = ++requestNumber;
			if (showLoading) setIsLoading(true);
			try {
				const params = untrack(() =>
					getMessageQueryParams(
						folder(),
						mailboxId(),
						{ ...filters(), cursor: currentCursor },
						folderId(),
					),
				);
				const data = await fetchMessageList(params, force);
				if (!cancelled && currentRequest === requestNumber) {
					setMessages(data.messages ?? []);
					setTotal(data.total ?? 0);
					setLimit(data.limit ?? untrack(filters)?.limit ?? 25);
					setNextCursor(data.nextCursor ?? null);
				}
			} finally {
				if (!cancelled && currentRequest === requestNumber) setIsLoading(false);
			}
		}

		void loadMessages(false, true);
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
			if (next) setCursors((current) => [...current, next]);
		},
		previousPage: () => {
			setCursors((current) =>
				current.length > 1 ? current.slice(0, -1) : current,
			);
		},
		updateMessages: setMessages,
	};
}
