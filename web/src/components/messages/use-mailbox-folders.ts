import { type Accessor, createEffect, createSignal, onCleanup } from "solid-js";
import type { CustomFolder } from "@/components/dashboard-nav-types";
import { fetchFolders } from "@/lib/api/endpoints";

// Shared across toolbars so reopening a menu shows the folders immediately instead of popping in.
const cache = new Map<string, CustomFolder[]>();

export function useMailboxFolders(
	mailboxId: Accessor<string | undefined>,
): Accessor<CustomFolder[]> {
	const [fetched, setFetched] = createSignal<{
		mailboxId: string;
		folders: CustomFolder[];
	} | null>(null);

	createEffect(() => {
		const id = mailboxId();
		if (!id) return;
		let cancelled = false;
		onCleanup(() => {
			cancelled = true;
		});
		fetchFolders(id)
			.then((items) => {
				const folders: CustomFolder[] = items
					.filter((item) => item.kind === "custom")
					.map((item) => ({
						id: item.id,
						name: item.name,
						color: item.color ?? "#2563eb",
					}));
				cache.set(id, folders);
				if (!cancelled) setFetched({ mailboxId: id, folders });
			})
			.catch(() => undefined);
	});

	return () => {
		const id = mailboxId();
		if (!id) return [];
		const current = fetched();
		return current?.mailboxId === id ? current.folders : (cache.get(id) ?? []);
	};
}
