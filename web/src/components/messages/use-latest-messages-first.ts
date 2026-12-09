import { createStoredToggle } from "./use-stored-toggle";

/** Whether conversations display newest to oldest. Enabled by default. */
export function useLatestMessagesFirst() {
	return createStoredToggle(
		"copod-latest-messages-first",
		"copod:latest-messages-first-changed",
	);
}
