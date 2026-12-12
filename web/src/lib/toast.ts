import { createSignal } from "solid-js";
import type { BulkMessageAction } from "@/lib/api/types";
import type { TranslationKey } from "@/lib/i18n/types";

const TOAST_MS = 3000;

const [toast, setToast] = createSignal<{ key: TranslationKey } | null>(null);
const [leaving, setLeaving] = createSignal(false);
let timer: ReturnType<typeof setTimeout> | undefined;
/** How long the way out takes before the toast is removed. */
const LEAVE_MS = 160;

/** The confirmation on screen; a newer one replaces it. */
export { leaving, toast };

export function showToast(key: TranslationKey) {
	clearTimeout(timer);
	setLeaving(false);
	setToast({ key });
	timer = setTimeout(() => {
		setLeaving(true);
		timer = setTimeout(() => setToast(null), LEAVE_MS);
	}, TOAST_MS);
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

/** Call once an action the reader asked for has succeeded. */
export function toastAction(action: BulkMessageAction) {
	showToast(ACTION_TOASTS[action]);
}
