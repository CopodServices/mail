import { createSignal } from "solid-js";
import type { BulkMessageAction } from "@/lib/api/types";
import type { TranslationKey } from "@/lib/i18n/types";
import { type KnownMessage, knownMessage } from "@/lib/messages/known-messages";

/** How long a toast stays; its timer bar runs for the same time. */
export const TOAST_MS = 4000;

/** What a toast is about: one message, or how many. */
export type ToastAbout = { message?: KnownMessage; count?: number };

const [toast, setToast] = createSignal<
	({ key: TranslationKey } & ToastAbout) | null
>(null);
const [leaving, setLeaving] = createSignal(false);
let timer: ReturnType<typeof setTimeout> | undefined;
/** How long the way out takes before the toast is removed. */
const LEAVE_MS = 160;

/** The confirmation on screen; a newer one replaces it. */
export { leaving, toast };

export function showToast(key: TranslationKey, about: ToastAbout = {}) {
	clearTimeout(timer);
	setLeaving(false);
	setToast({ key, ...about });
	timer = setTimeout(dismissToast, TOAST_MS);
}

export function dismissToast() {
	clearTimeout(timer);
	setLeaving(true);
	timer = setTimeout(() => setToast(null), LEAVE_MS);
}

const ACTION_TOASTS: Record<BulkMessageAction, TranslationKey> = {
	read: "toast.read",
	unread: "toast.unread",
	archive: "toast.archived",
	spam: "toast.spam",
	trash: "toast.trashed",
	inbox: "toast.inbox",
	folder: "toast.moved",
	delete: "toast.deleted",
};

/** Names the one message, or says how many there were. */
export function aboutMessages(ids: string[]): ToastAbout {
	return ids.length > 1
		? { count: ids.length }
		: { message: ids[0] ? knownMessage(ids[0]) : undefined };
}

/** Call once an action the reader asked for has succeeded. */
export function toastAction(action: BulkMessageAction, ids: string[] = []) {
	showToast(ACTION_TOASTS[action], aboutMessages(ids));
}
