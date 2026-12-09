import { createEffect, on } from "solid-js";
import { markMessagesReadInCaches } from "@/hooks/utils";
import { setMessageRead } from "@/lib/api/endpoints";

export function MarkAsRead(props: { messageId: string }) {
	createEffect(
		on(
			() => props.messageId,
			(messageId) => {
				setMessageRead(messageId, true)
					.then(() => {
						markMessagesReadInCaches([messageId], true);
						window.dispatchEvent(new Event("copod:messages-changed"));
					})
					.catch(() => {
						// silently fail
					});
			},
		),
	);

	return null;
}
