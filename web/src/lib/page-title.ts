/**
 * What the browser tab says, the way Gmail writes it: the open message's
 * subject, or the folder and its unread count, then the address and the app.
 */
import { createSignal } from "solid-js";

const [listTitle, setListTitle] = createSignal<string | null>(null);
const [openSubject, setOpenSubject] = createSignal<string | null>(null);

export { listTitle, openSubject, setListTitle, setOpenSubject };

export function formatFolderTitle(label: string, count: number): string {
	return count > 0 ? `${label} (${count.toLocaleString("en-US")})` : label;
}

export function formatPageTitle(
	subject: string | null,
	folder: string | null,
	address: string | null,
	appName: string,
): string {
	const first = subject ?? folder;
	return (first ? [first, address, appName] : [appName])
		.filter(Boolean)
		.join(" - ");
}
