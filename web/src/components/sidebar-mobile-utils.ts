import { createSignal, onCleanup, onMount } from "solid-js";

const mobileQuery = "(max-width: 767px)";

export function isMobileViewport(): boolean {
	return window.matchMedia(mobileQuery).matches;
}

/** Reactive phone-width check; false until mounted. */
export function useIsMobile(): () => boolean {
	const [mobile, setMobile] = createSignal(false);
	onMount(() => {
		const media = window.matchMedia(mobileQuery);
		const sync = () => setMobile(media.matches);
		sync();
		media.addEventListener("change", sync);
		onCleanup(() => media.removeEventListener("change", sync));
	});
	return mobile;
}
