import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatUserDate } from "@/lib/time/utils";
import { ContactAvatarForm } from "./contact-avatar-form";
import type {
	ContactDetailsRecord,
	ContactDetailsTriggerProps,
} from "./contact-details-types";
import {
	fetchContactDetails,
	updateContactName,
} from "./contact-details-utils";

export function ContactDetailsTrigger(props: ContactDetailsTriggerProps) {
	const { t } = useLanguage();
	const [open, setOpen] = createSignal(false);
	const visibleLabel = () => props.label ?? props.name;
	const [renamed, setRenamed] = createSignal<{
		from: string;
		value: string;
	} | null>(null);
	const shownName = () => {
		const current = renamed();
		return current?.from === visibleLabel() ? current.value : visibleLabel();
	};
	const [contact, setContact] = createSignal<ContactDetailsRecord | null>(null);
	const [displayName, setDisplayName] = createSignal(props.name);
	const [loading, setLoading] = createSignal(false);
	const [saving, setSaving] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);

	function handleOpenChange(next: boolean) {
		if (next) {
			setLoading(true);
			setError(null);
		}
		setOpen(next);
	}

	createEffect(() => {
		const mailboxId = props.mailboxId;
		const address = props.address;
		if (!open() || !mailboxId) return;
		let cancelled = false;
		onCleanup(() => {
			cancelled = true;
		});
		fetchContactDetails(mailboxId, address)
			.then((nextContact) => {
				if (cancelled) return;
				setContact(nextContact);
				setDisplayName(nextContact.displayName ?? props.name);
			})
			.catch((loadError) => {
				if (!cancelled)
					setError(
						loadError instanceof Error
							? loadError.message
							: t("contact.loadFailed"),
					);
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
	});

	async function saveContact() {
		const mailboxId = props.mailboxId;
		if (!mailboxId || !displayName().trim()) return;
		setSaving(true);
		setError(null);
		try {
			const updated = await updateContactName(
				mailboxId,
				props.address,
				displayName(),
			);
			const nextName = updated.displayName ?? displayName().trim();
			setContact(updated);
			if (!props.label) setRenamed({ from: visibleLabel(), value: nextName });
			setOpen(false);
			window.dispatchEvent(
				new CustomEvent("copod:contact-changed", {
					detail: { email: updated.email, displayName: nextName },
				}),
			);
		} catch (saveError) {
			setError(
				saveError instanceof Error
					? saveError.message
					: t("contact.updateFailed"),
			);
		} finally {
			setSaving(false);
		}
	}

	return (
		<Show
			when={props.mailboxId}
			fallback={<span class={props.class}>{shownName()}</span>}
		>
			{(mailboxId) => (
				<>
					<button
						type="button"
						onClick={() => handleOpenChange(true)}
						class={`${props.class ?? ""} rounded-sm text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-200`}
					>
						{shownName()}
					</button>
					<Dialog open={open()} onOpenChange={handleOpenChange}>
						<DialogContent>
							<DialogHeader>
								<DialogTitle>{t("contact.title")}</DialogTitle>
								<DialogDescription>
									{t("contact.description")}
								</DialogDescription>
							</DialogHeader>
							<div class="space-y-5">
								<div class="flex flex-col items-start gap-4">
									<ContactAvatarForm
										mailboxId={mailboxId()}
										address={props.address}
										name={displayName()}
										hasAvatar={contact()?.hasAvatar ?? false}
										onAvatarChange={(hasAvatar) =>
											setContact((current) =>
												current ? { ...current, hasAvatar } : current,
											)
										}
									/>
								</div>
								<div class="space-y-2">
									<Label for="contact-display-name">{t("contact.name")}</Label>
									<Input
										id="contact-display-name"
										value={displayName()}
										onInput={(event) =>
											setDisplayName(event.currentTarget.value)
										}
										disabled={loading() || saving()}
									/>
								</div>
								<div class="space-y-2">
									<Label for="contact-email">{t("contact.email")}</Label>
									<Input
										id="contact-email"
										value={contact()?.email ?? props.address}
										disabled
									/>
								</div>
								<div class="grid gap-3 rounded-lg bg-neutral-50 p-3 text-sm sm:grid-cols-2">
									<div>
										<p class="text-xs font-medium uppercase text-neutral-400">
											{t("contact.source")}
										</p>
										<p class="mt-1 capitalize text-neutral-700">
											{contact()?.source ?? t("contact.sourceEmail")}
										</p>
									</div>
									<div>
										<p class="text-xs font-medium uppercase text-neutral-400">
											{t("contact.lastSeen")}
										</p>
										<p class="mt-1 text-neutral-700">
											{contact()?.lastSeenAt
												? formatUserDate(contact()!.lastSeenAt!, {
														month: "short",
														day: "2-digit",
														year: "numeric",
													})
												: t("contact.unknown")}
										</p>
									</div>
									<Show when={contact()?.blocked}>
										<p class="text-sm font-medium text-red-600">
											{t("contact.blocked")}
										</p>
									</Show>
								</div>
								<Show when={error()}>
									<p class="text-sm text-red-600">{error()}</p>
								</Show>
								<Button
									type="button"
									onClick={saveContact}
									disabled={loading() || saving() || !displayName().trim()}
								>
									{saving() ? t("contact.saving") : t("contact.save")}
								</Button>
							</div>
						</DialogContent>
					</Dialog>
				</>
			)}
		</Show>
	);
}
