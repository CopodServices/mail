import { createEffect } from "solid-js";
import { useBranding } from "@/components/branding-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { getMailboxAddress } from "@/components/messages/utils";
import { formatPageTitle, listTitle, openSubject } from "@/lib/page-title";

/** The one writer of the tab title inside the signed-in frame. */
export function DocumentTitle() {
	const mailbox = useSelectedMailbox();
	const branding = useBranding();
	createEffect(() => {
		document.title = formatPageTitle(
			openSubject(),
			listTitle(),
			getMailboxAddress(mailbox.selectedMailbox),
			branding.appName,
		);
	});
	return null;
}
