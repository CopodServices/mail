import { createEffect, createSignal, on, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api/client";

/**
 * The name recipients see beside this mailbox's address in the From header.
 * Saving updates the selected mailbox so the composer picks it up immediately.
 */
export function MailboxDisplayNameForm() {
	const { t } = useLanguage();
	const mailbox = useSelectedMailbox();
	const [value, setValue] = createSignal(
		mailbox.selectedMailbox?.displayName ?? "",
	);
	const [saving, setSaving] = createSignal(false);
	const [status, setStatus] = createSignal<"idle" | "saved" | "failed">("idle");

	createEffect(
		on(
			[
				() => mailbox.selectedMailbox?.id,
				() => mailbox.selectedMailbox?.displayName,
			],
			() => {
				setValue(mailbox.selectedMailbox?.displayName ?? "");
				setStatus("idle");
			},
		),
	);

	async function save() {
		const selected = mailbox.selectedMailbox;
		if (!selected) return;
		const address = selected.localPart + "@" + selected.hostname;
		const trimmedValue = value().trim() ? value().trim() : null;
		setSaving(true);
		setStatus("idle");
		try {
			const response = await apiFetch(
				"/api/mailboxes/" + encodeURIComponent(address),
				{
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ display_name: trimmedValue }),
				},
			);
			if (!response.ok) throw new Error("save failed");
			mailbox.setSelectedMailbox({ ...selected, displayName: trimmedValue });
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
					value={value()}
					onInput={(event) => setValue(event.currentTarget.value)}
					placeholder={t("settings.displayName.placeholder")}
					maxLength={120}
				/>

				<div class="flex items-center gap-3">
					<Button type="button" onClick={() => void save()} disabled={saving()}>
						{t("settings.displayName.save")}
					</Button>
					<Show when={status() === "saved"}>
						<span class="text-sm text-neutral-500">
							{t("settings.displayName.saved")}
						</span>
					</Show>
					<Show when={status() === "failed"}>
						<span class="text-sm text-red-600">
							{t("settings.displayName.saveFailed")}
						</span>
					</Show>
				</div>
			</div>
		</Show>
	);
}
