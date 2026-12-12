import { useBeforeLeave } from "@solidjs/router";
import { onCleanup, onMount } from "solid-js";
import { useCompose } from "@/components/compose/compose-context";
import { entryAssets, isNewRelease } from "@/lib/app-version";

const CHECK_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Moves an open tab onto a newly deployed build without asking for a refresh:
 * once one is out, the next change of page loads it from the server. Opening a
 * message keeps the same page, and an open composer is never interrupted.
 */
export function AutoUpdate() {
	const compose = useCompose();
	let outdated = false;

	onMount(() => {
		const loaded = entryAssets(
			Array.from(
				document.querySelectorAll("script[src], link[href]"),
				(node) => node.getAttribute("src") ?? node.getAttribute("href"),
			).join(" "),
		);
		// The dev server has no hashed build to compare.
		if (loaded.length === 0) return;

		const check = async () => {
			if (outdated || document.hidden) return;
			try {
				const response = await fetch("/", { cache: "no-store" });
				if (response.ok) outdated = isNewRelease(loaded, await response.text());
			} catch {
				// Offline: the next check tries again.
			}
		};
		const timer = window.setInterval(check, CHECK_INTERVAL_MS);
		document.addEventListener("visibilitychange", check);
		void check();
		onCleanup(() => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", check);
		});
	});

	useBeforeLeave((event) => {
		if (!outdated || compose.open || typeof event.to !== "string") return;
		const from = event.from.pathname.replace(/\/$/, "");
		const target = new URL(
			event.to,
			`${window.location.origin}${event.from.pathname}`,
		);
		if (from === "/compose" || from === target.pathname.replace(/\/$/, ""))
			return;
		event.preventDefault();
		window.location.assign(target.href);
	});

	return null;
}
