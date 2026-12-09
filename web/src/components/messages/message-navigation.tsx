import { useLocation, useNavigate } from "@solidjs/router";
import { createEffect, createSignal, on, onCleanup, Show } from "solid-js";
import type { Message } from "@/hooks/types";
import { primeMessageDetail } from "@/lib/messages/detail-cache";
import type { MessageNavigationState } from "./message-navigation-types";

export function useMessageNavigation(
	href: () => string,
	message: () => Message,
): MessageNavigationState {
	const location = useLocation();
	const navigate = useNavigate();
	const [progress, setProgress] = createSignal<number | null>(null);

	createEffect(
		on(
			() => location.pathname + location.search,
			() => {
				if (progress() === null) return;
				setProgress(100);
				const timer = window.setTimeout(() => setProgress(null), 220);
				onCleanup(() => window.clearTimeout(timer));
			},
			{ defer: true },
		),
	);

	function onNavigate(event: MouseEvent, markRead = false) {
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
			return;
		event.preventDefault();
		const current = message();
		primeMessageDetail({ ...current, read: markRead || current.read });
		setProgress(12);
		try {
			navigate(href());
		} catch {
			setProgress(null);
		}
	}

	return {
		get progress() {
			return progress();
		},
		onNavigate,
	};
}

export function MessageNavigationProgress(props: { progress: number | null }) {
	return (
		<Show when={props.progress !== null}>
			<div class="fixed inset-x-0 top-0 z-[120] h-1 bg-blue-100">
				<div
					class="h-full bg-blue-600 transition-[width] duration-100 ease-out"
					style={{ width: `${props.progress}%` }}
				/>
			</div>
		</Show>
	);
}
