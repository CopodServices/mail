import { type Accessor, createEffect, createSignal, on } from "solid-js";

export function useMessageContentScroll(
	messageId: Accessor<string>,
	loading: Accessor<boolean>,
) {
	let scrollEl: HTMLDivElement | undefined;
	const [scrolled, setScrolled] = createSignal(false);

	createEffect(
		on([messageId, loading], () => {
			setScrolled((scrollEl?.scrollTop ?? 0) > 0);
		}),
	);

	createEffect(
		on(messageId, () => {
			if (scrollEl) scrollEl.scrollTop = 0;
			setScrolled(false);
		}),
	);

	function handleScroll() {
		setScrolled((scrollEl?.scrollTop ?? 0) > 0);
	}

	return {
		scrollRef: (el: HTMLDivElement) => {
			scrollEl = el;
		},
		scrolled,
		handleScroll,
	};
}
