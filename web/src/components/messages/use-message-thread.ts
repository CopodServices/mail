import { type Accessor, createEffect, createSignal, onCleanup } from "solid-js";
import type { ThreadMessage } from "@/hooks/types";
import { type ApiThreadMessage, adaptThreadMessage } from "@/lib/api/adapters";
import { apiFetch } from "@/lib/api/client";
import type { UseMessageThreadResult } from "./conversation-thread-types";

/** Loads every message in the conversation of `messageId`; refetches when mail changes. */
export function useMessageThread(
	messageId: Accessor<string>,
	threadId: Accessor<string | null | undefined>,
): UseMessageThreadResult {
	const [messages, setMessages] = createSignal<ThreadMessage[]>([]);
	const [loading, setLoading] = createSignal(false);

	createEffect(() => {
		const id = messageId();
		if (!threadId()) return;
		let cancelled = false;
		let refreshTimer: number | null = null;
		async function load() {
			setLoading(true);
			try {
				const response = await apiFetch(`/api/messages/${id}/thread`);
				const payload = (await response.json()) as {
					data?: { messages?: ApiThreadMessage[] };
				};
				if (!cancelled)
					setMessages(
						response.ok
							? (payload.data?.messages ?? []).map(adaptThreadMessage)
							: [],
					);
			} catch {
				if (!cancelled) setMessages([]);
			} finally {
				if (!cancelled) setLoading(false);
			}
		}
		void load();
		function scheduleLoad() {
			if (document.visibilityState !== "visible") return;
			if (refreshTimer) window.clearTimeout(refreshTimer);
			refreshTimer = window.setTimeout(() => {
				refreshTimer = null;
				void load();
			}, 150);
		}
		window.addEventListener("copod:messages-changed", scheduleLoad);
		onCleanup(() => {
			cancelled = true;
			window.removeEventListener("copod:messages-changed", scheduleLoad);
			if (refreshTimer) window.clearTimeout(refreshTimer);
		});
	});

	return {
		get messages() {
			return threadId() ? messages() : [];
		},
		get loading() {
			return loading();
		},
	};
}
