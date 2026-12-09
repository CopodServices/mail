import { Folder } from "lucide-solid";
import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	onCleanup,
} from "solid-js";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { fetchFolders } from "@/lib/api/endpoints";
import { folderListHref } from "@/lib/mail-routes";
import type { CustomFolderSummary } from "./custom-folder-config-types";
import type { MessageFolderConfig } from "./types";

export function useCustomFolderConfig(
	folderId: Accessor<string>,
): Accessor<MessageFolderConfig> {
	const mailbox = useSelectedMailbox();
	const [folderName, setFolderName] = createSignal("Folder");

	createEffect(() => {
		const id = folderId();
		const mailboxId = mailbox.selectedMailbox?.id;
		if (!mailboxId) return;
		let cancelled = false;
		onCleanup(() => {
			cancelled = true;
		});
		fetchFolders(mailboxId)
			.then((items: Pick<CustomFolderSummary, "id" | "name">[]) => {
				if (cancelled) return;
				const folder = items.find((item) => item.id === id);
				if (folder) setFolderName(folder.name);
			})
			.catch(() => {});
	});

	return createMemo(() => ({
		folder: "inbox" as const,
		folderId: folderId(),
		title: folderName(),
		emptyText: "No emails in this folder",
		hrefPrefix: folderListHref(folderId()),
		icon: Folder,
		showRowBadge: false,
	}));
}
