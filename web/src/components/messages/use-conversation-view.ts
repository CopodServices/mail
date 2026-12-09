import { createStoredToggle } from "./use-stored-toggle";

/**
 * Whether lists collapse each conversation to one row. On by default and
 * remembered per browser; every open list follows a change immediately.
 */
export function useConversationView() {
	return createStoredToggle(
		"copod-conversation-view",
		"copod:conversation-view-changed",
	);
}
