import { createSignal, onCleanup, onMount } from "solid-js";
import {
	loadShortcutsEnabled,
	updateShortcutsEnabled,
} from "./use-shortcuts-enabled-utils";

/** Loads and updates the signed-in account's keyboard shortcut preference. */
export function useShortcutsEnabled() {
	const [enabled, setEnabledState] = createSignal(false);
	const [isLoading, setIsLoading] = createSignal(true);
	const [error, setError] = createSignal<string | null>(null);

	onMount(() => {
		let cancelled = false;
		onCleanup(() => {
			cancelled = true;
		});
		loadShortcutsEnabled()
			.then((storedEnabled) => {
				if (!cancelled) setEnabledState(storedEnabled);
			})
			.catch((loadError) => {
				if (cancelled) return;
				setEnabledState(true);
				setError(
					loadError instanceof Error
						? loadError.message
						: "Failed to load shortcut settings",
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
			setEnabledState(await updateShortcutsEnabled(next));
		} catch (updateError) {
			setEnabledState(previous);
			const message =
				updateError instanceof Error
					? updateError.message
					: "Failed to update shortcut settings";
			setError(message);
			throw new Error(message);
		}
	}

	return { enabled, error, isLoading, setEnabled };
}
