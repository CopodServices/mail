"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Loads one thing from the admin API and keeps it with its error and a reload.
 * A load that finishes after a newer one started is dropped.
 */
export function useResource<T>(load: () => Promise<T>, deps: unknown[] = []) {
	const [data, setData] = useState<T | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const generation = useRef(0);

	const reload = useCallback(async () => {
		const current = ++generation.current;
		setLoading(true);
		try {
			const value = await load();
			if (current !== generation.current) return;
			setData(value);
			setError(null);
		} catch (err) {
			if (current !== generation.current) return;
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			if (current === generation.current) setLoading(false);
		}
	}, deps);

	useEffect(() => {
		void reload();
	}, [reload]);

	return { data, setData, error, loading, reload };
}
