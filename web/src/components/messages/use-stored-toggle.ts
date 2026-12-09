import { createSignal, onCleanup, onMount } from "solid-js";

/**
 * A boolean preference kept in localStorage ("off" disables, anything else is
 * on) and announced on `event`, so every open view follows a change at once.
 */
export function createStoredToggle(
	storageKey: string,
	changeEvent: string,
): [() => boolean, (next: boolean) => void] {
	const read = () => {
		try {
			return localStorage.getItem(storageKey) !== "off";
		} catch {
			return true;
		}
	};
	const [enabled, setEnabled] = createSignal(true);

	onMount(() => {
		const sync = () => setEnabled(read());
		sync();
		window.addEventListener(changeEvent, sync);
		window.addEventListener("storage", sync);
		onCleanup(() => {
			window.removeEventListener(changeEvent, sync);
			window.removeEventListener("storage", sync);
		});
	});

	function update(next: boolean) {
		try {
			localStorage.setItem(storageKey, next ? "on" : "off");
		} catch {
			// Private mode or blocked storage: the toggle still applies for this page.
		}
		setEnabled(next);
		window.dispatchEvent(new Event(changeEvent));
	}

	return [enabled, update];
}
