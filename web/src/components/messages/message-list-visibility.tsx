import { createContext, useContext } from "solid-js";
import type { MessageListVisibility } from "./types";

/** The fields are getters: read them where they are used so they stay reactive. */
export const MessageListVisibilityContext =
	createContext<MessageListVisibility>({
		visible: true,
		toggle: () => undefined,
		singleColumn: false,
		backHref: "/inbox",
		backLabel: "Inbox",
	});

export function useMessageListVisibility() {
	return useContext(MessageListVisibilityContext);
}
