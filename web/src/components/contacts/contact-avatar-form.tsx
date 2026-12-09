import { Camera, LoaderCircle } from "lucide-solid";
import { createSignal, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { Input } from "@/components/ui/input";
import { dispatchContactAvatarChanged } from "@/lib/contacts/avatar-client";
import { normalizeEmailAddress } from "@/lib/email/address";
import { ContactAvatar } from "./contact-avatar";
import type { ContactAvatarFormProps } from "./contact-avatar-form-types";
import {
	CONTACT_AVATAR_ACCEPT,
	removeContactAvatar,
	uploadContactAvatar,
	validateContactAvatar,
} from "./contact-avatar-form-utils";

export function ContactAvatarForm(props: ContactAvatarFormProps) {
	const { t } = useLanguage();
	let inputRef: HTMLInputElement | undefined;
	const [busy, setBusy] = createSignal(false);
	const [status, setStatus] = createSignal<string | null>(null);

	async function onPick(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		const file = input.files?.[0] ?? null;
		input.value = "";
		if (!file) return;
		const validationError = validateContactAvatar(file);
		if (validationError) {
			setStatus(validationError);
			return;
		}

		setBusy(true);
		setStatus(null);
		try {
			await uploadContactAvatar(props.mailboxId, props.address, file);
			props.onAvatarChange(true);
			dispatchContactAvatarChanged({
				email: normalizeEmailAddress(props.address),
				hasAvatar: true,
			});
		} catch (error) {
			setStatus(
				error instanceof Error ? error.message : t("avatar.uploadFailed"),
			);
		} finally {
			setBusy(false);
		}
	}

	async function onRemove() {
		setBusy(true);
		setStatus(null);
		try {
			await removeContactAvatar(props.mailboxId, props.address);
			props.onAvatarChange(false);
			dispatchContactAvatarChanged({
				email: normalizeEmailAddress(props.address),
				hasAvatar: false,
			});
		} catch (error) {
			setStatus(
				error instanceof Error ? error.message : t("avatar.removeFailed"),
			);
		} finally {
			setBusy(false);
		}
	}

	return (
		<div class="flex flex-col items-start gap-2">
			<Input
				ref={inputRef}
				type="file"
				accept={CONTACT_AVATAR_ACCEPT}
				class="hidden"
				onChange={onPick}
			/>
			<div class="flex items-center gap-3">
				<button
					type="button"
					onClick={() => inputRef?.click()}
					disabled={busy()}
					class="group relative h-14 w-14 overflow-hidden rounded-full outline-none ring-blue-500 focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-wait"
					aria-label={
						props.hasAvatar
							? t("avatar.change", { name: props.name })
							: t("avatar.upload", { name: props.name })
					}
				>
					<ContactAvatar
						mailboxId={props.mailboxId}
						address={props.address}
						name={props.name}
						hasManagedAvatar={props.hasAvatar}
						class="h-14 w-14 text-lg"
					/>
					<span class="absolute inset-0 flex items-center justify-center bg-neutral-950/55 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
						<Show
							when={busy()}
							fallback={<Camera class="h-5 w-5 text-white" />}
						>
							<LoaderCircle class="h-5 w-5 animate-spin text-white" />
						</Show>
					</span>
				</button>
				<div>
					<p class="text-sm font-medium text-neutral-900">
						{t("avatar.title")}
					</p>
					<p class="text-xs text-neutral-500">{t("avatar.contactHint")}</p>
					<Show when={props.hasAvatar}>
						<button
							type="button"
							onClick={() => void onRemove()}
							disabled={busy()}
							class="mt-1 text-xs font-medium text-blue-600 hover:underline disabled:text-neutral-400"
						>
							{t("avatar.remove")}
						</button>
					</Show>
				</div>
			</div>
			<Show when={status()}>
				<p class="text-xs text-red-600">{status()}</p>
			</Show>
		</div>
	);
}
