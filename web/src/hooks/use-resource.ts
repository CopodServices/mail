import { createEffect, createSignal } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { errorMessage } from "@/lib/admin/client";

/**
 * Loads one thing from the admin API and keeps it with its error and a reload.
 * Signals read synchronously by `load` (a filter, say) re-run it when they
 * change; a load that finishes after a newer one started is dropped.
 */
export function createLoader<T>(load: () => Promise<T>) {
	const { t } = useLanguage();
	const [data, setData] = createSignal<T | null>(null);
	const [error, setError] = createSignal<string | null>(null);
	const [loading, setLoading] = createSignal(true);
	let generation = 0;

	async function reload() {
		const current = ++generation;
		setLoading(true);
		try {
			const value = await load();
			if (current !== generation) return;
			setData(() => value);
			setError(null);
		} catch (err) {
			if (current !== generation) return;
			setError(errorMessage(err, t));
		} finally {
			if (current === generation) setLoading(false);
		}
	}

	createEffect(() => {
		void reload();
	});

	return { data, error, loading, reload };
}
