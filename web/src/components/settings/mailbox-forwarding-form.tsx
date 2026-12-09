import { createEffect, createSignal, on, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateMailboxForwarding } from "@/lib/api/endpoints";

/**
 * The address every message arriving in this mailbox is copied to. Saving an
 * empty address turns forwarding off, and the stored value updates the selected
 * mailbox so the rest of the client sees the change at once.
 */
export function MailboxForwardingForm() {
	const { t } = useLanguage();
	const mailbox = useSelectedMailbox();
	const [value, setValue] = createSignal(
		mailbox.selectedMailbox?.forwardTo ?? "",
	);
	const [saving, setSaving] = createSignal(false);
	const [status, setStatus] = createSignal<"idle" | "saved" | "failed">("idle");

	createEffect(
		on(
			[
				() => mailbox.selectedMailbox?.id,
				() => mailbox.selectedMailbox?.forwardTo,
			],
			() => {
				setValue(mailbox.selectedMailbox?.forwardTo ?? "");
				setStatus("idle");
			},
		),
	);

	async function save() {
		const selected = mailbox.selectedMailbox;
		if (!selected) return;
		const address = selected.localPart + "@" + selected.hostname;
		const trimmed = value().trim();
		setSaving(true);
		setStatus("idle");
		try {
			const forwardTo = await updateMailboxForwarding(
				address,
				trimmed ? trimmed : null,
			);
			mailbox.setSelectedMailbox({ ...selected, forwardTo });
			setStatus("saved");
		} catch {
			setStatus("failed");
		} finally {
			setSaving(false);
		}
	}

	return (
		<Show when={mailbox.selectedMailbox}>
			<div class="space-y-3">
				<Input
					type="email"
					value={value()}
					onInput={(event) => setValue(event.currentTarget.value)}
					placeholder="name@example.com"
					autocomplete="off"
					aria-label={t("settings.forwarding.addressLabel")}
				/>
				<p class="text-xs text-neutral-500">{t("settings.forwarding.hint")}</p>
				<div class="flex items-center gap-3">
					<Button type="button" onClick={() => void save()} disabled={saving()}>
						{t("settings.forwarding.save")}
					</Button>
					<Show when={status() === "saved"}>
						<span class="text-sm text-neutral-500">
							{t("settings.forwarding.saved")}
						</span>
					</Show>
					<Show when={status() === "failed"}>
						<span class="text-sm text-red-600">
							{t("settings.forwarding.saveFailed")}
						</span>
					</Show>
				</div>
			</div>
		</Show>
	);
}
