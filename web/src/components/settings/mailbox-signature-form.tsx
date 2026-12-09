import { createEffect, createSignal, on, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api/client";

/**
 * The signature the composer appends to new messages from this mailbox.
 * Saving updates the selected mailbox so compose picks it up immediately.
 */
export function MailboxSignatureForm() {
	const { t } = useLanguage();
	const mailbox = useSelectedMailbox();
	const [value, setValue] = createSignal(
		mailbox.selectedMailbox?.signature ?? "",
	);
	const [saving, setSaving] = createSignal(false);
	const [status, setStatus] = createSignal<"idle" | "saved" | "failed">("idle");

	createEffect(
		on(
			[
				() => mailbox.selectedMailbox?.id,
				() => mailbox.selectedMailbox?.signature,
			],
			() => {
				setValue(mailbox.selectedMailbox?.signature ?? "");
				setStatus("idle");
			},
		),
	);

	async function save() {
		const selected = mailbox.selectedMailbox;
		if (!selected) return;
		const address = selected.localPart + "@" + selected.hostname;
		const trimmedValue = value().trim() ? value() : null;
		setSaving(true);
		setStatus("idle");
		try {
			const response = await apiFetch(
				"/api/mailboxes/" + encodeURIComponent(address),
				{
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ signature: trimmedValue }),
				},
			);
			if (!response.ok) throw new Error("save failed");
			mailbox.setSelectedMailbox({ ...selected, signature: trimmedValue });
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
				<Textarea
					value={value()}
					onInput={(event) => setValue(event.currentTarget.value)}
					placeholder={t("settings.signature.placeholder")}
					rows={4}
				/>

				<div class="flex items-center gap-3">
					<Button type="button" onClick={() => void save()} disabled={saving()}>
						{t("settings.signature.save")}
					</Button>
					<Show when={status() === "saved"}>
						<span class="text-sm text-neutral-500">
							{t("settings.signature.saved")}
						</span>
					</Show>
					<Show when={status() === "failed"}>
						<span class="text-sm text-red-600">
							{t("settings.signature.saveFailed")}
						</span>
					</Show>
				</div>
			</div>
		</Show>
	);
}
