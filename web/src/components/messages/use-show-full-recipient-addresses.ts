import { createSignal, onCleanup, onMount } from "solid-js";
import {
	loadShowFullRecipientAddresses,
	updateShowFullRecipientAddresses,
} from "./use-show-full-recipient-addresses-utils";

/** The signed-in user's choice for To, Cc, and Bcc. Default is the mailbox only. */
export function useShowFullRecipientAddresses() {
	const [enabled, setEnabledState] = createSignal(false);
	const [isLoading, setIsLoading] = createSignal(true);
	const [error, setError] = createSignal<string | null>(null);

	onMount(() => {
		let cancelled = false;
		onCleanup(() => {
			cancelled = true;
		});
		loadShowFullRecipientAddresses()
			.then((stored) => {
				if (!cancelled) setEnabledState(stored);
			})
			.catch((loadError) => {
				if (cancelled) return;
				setError(
					loadError instanceof Error
						? loadError.message
						: "Failed to load recipient address settings",
				);
			})
			.finally(() => {
				if (!cancelled) setIsLoading(false);
			});
	});

	async function setEnabled(next: boolean) {
		const previous = enabled();
		setEnabledState(next);
		setError(null);
		try {
			setEnabledState(await updateShowFullRecipientAddresses(next));
		} catch (updateError) {
			setEnabledState(previous);
			const message =
				updateError instanceof Error
					? updateError.message
					: "Failed to update recipient address settings";
			setError(message);
			throw new Error(message);
		}
	}

	return { enabled, error, isLoading, setEnabled };
}
