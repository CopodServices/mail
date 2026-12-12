import {
	type Accessor,
	createEffect,
	createSignal,
	onCleanup,
	untrack,
} from "solid-js";
import type { MessageCounts, MessageCountsDelta } from "./types";
import {
	applyMessageCountsDelta,
	clearMessageCountsCache,
	fetchMessageCounts,
} from "./utils";

const REFRESH_DEBOUNCE_MS = 150;

const emptyCounts: MessageCounts = {
	folders: {
		inbox: { total: 0, unread: 0 },
		starred: { total: 0, unread: 0 },
		snoozed: { total: 0, unread: 0 },
		sent: { total: 0, unread: 0 },
		scheduled: { total: 0, unread: 0 },
		drafts: { total: 0, unread: 0 },
		archived: { total: 0, unread: 0 },
		spam: { total: 0, unread: 0 },
		trash: { total: 0, unread: 0 },
	},
	customFolders: {},
	mailboxes: [],
};

/** The last counts seen per mailbox, so a remounted view never shows zeroes. */
const lastCounts = new Map<string, MessageCounts>();

export function useMessageCounts(
	mailboxId: Accessor<string | null | undefined>,
	enabled: Accessor<boolean> = () => true,
) {
	const [counts, setCounts] = createSignal<MessageCounts>(
		lastCounts.get(untrack(mailboxId) ?? "all") ?? emptyCounts,
	);
	const [isLoading, setIsLoading] = createSignal(untrack(enabled));

	createEffect(() => {
		const id = mailboxId();
		if (!enabled()) {
			setIsLoading(false);
			return;
		}

		let cancelled = false;
		let refreshTimer: number | null = null;
		let requestNumber = 0;

		async function loadCounts(force = false) {
			const currentRequest = ++requestNumber;
			setIsLoading(true);
			try {
				const nextCounts = await fetchMessageCounts(id, force);
				if (!cancelled && currentRequest === requestNumber) {
					if (nextCounts) lastCounts.set(id ?? "all", nextCounts);
					setCounts(nextCounts ?? emptyCounts);
				}
			} finally {
				if (!cancelled && currentRequest === requestNumber) setIsLoading(false);
			}
		}

		const remembered = lastCounts.get(id ?? "all");
		if (remembered) setCounts(remembered);
		void loadCounts();
		function onMessagesChanged() {
			clearMessageCountsCache();
			if (document.visibilityState !== "visible") return;
			if (refreshTimer) window.clearTimeout(refreshTimer);
			refreshTimer = window.setTimeout(() => {
				refreshTimer = null;
				void loadCounts(true);
			}, REFRESH_DEBOUNCE_MS);
		}
		function onMessageCountsDelta(event: Event) {
			const detail = (event as CustomEvent<MessageCountsDelta>).detail;
			if (!detail) return;
			setCounts((current) => applyMessageCountsDelta(current, detail));
		}
		window.addEventListener("copod:messages-changed", onMessagesChanged);
		window.addEventListener("copod:message-counts-changed", onMessagesChanged);
		window.addEventListener("copod:message-counts-delta", onMessageCountsDelta);

		onCleanup(() => {
			cancelled = true;
			window.removeEventListener("copod:messages-changed", onMessagesChanged);
			window.removeEventListener(
				"copod:message-counts-changed",
				onMessagesChanged,
			);
			window.removeEventListener(
				"copod:message-counts-delta",
				onMessageCountsDelta,
			);
			if (refreshTimer) window.clearTimeout(refreshTimer);
		});
	});

	return { counts, isLoading };
}
