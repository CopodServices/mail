import { For, Show } from "solid-js";
import { ContactDetailsTrigger } from "@/components/contacts/contact-details";
import { getEmailAddress } from "@/lib/email/address";
import {
	formatRecipientAddress,
	type RecipientAddressStyle,
	recipientContactName,
} from "@/lib/email/recipient-display";

export function RecipientList(props: {
	entries: string[];
	mailboxId: string | null;
	style: RecipientAddressStyle;
}) {
	return (
		<Show when={props.entries.length > 0} fallback={<>—</>}>
			<For each={props.entries}>
				{(entry, index) => (
					<span title={getEmailAddress(entry)}>
						{index() > 0 && ", "}
						<ContactDetailsTrigger
							mailboxId={props.mailboxId}
							address={entry}
							name={recipientContactName(entry)}
							label={formatRecipientAddress(entry, props.style)}
						/>
					</span>
				)}
			</For>
		</Show>
	);
}
