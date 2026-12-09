import { createEffect, createSignal, on, onCleanup, Show } from "solid-js";
import { ProgressiveAvatarImage } from "@/components/progressive-avatar-image";
import { getAvatarColorStyle } from "@/lib/avatar-colors";
import { CONTACT_AVATAR_CHANGED_EVENT } from "@/lib/contacts/avatar-client";
import { normalizeEmailAddress } from "@/lib/email/address";
import { cn } from "@/lib/utils";
import type { ContactAvatarProps } from "./contact-avatar-types";
import {
	getContactAvatarInitial,
	getManagedContactAvatarUrl,
} from "./contact-avatar-utils";

export function ContactAvatar(props: ContactAvatarProps) {
	const [managedAvatar, setManagedAvatar] = createSignal(
		props.hasManagedAvatar ?? false,
	);
	const [imageFailed, setImageFailed] = createSignal(false);
	const [avatarVersion, setAvatarVersion] = createSignal(0);

	createEffect(
		on(
			[
				() => props.address,
				() => props.hasManagedAvatar,
				() => props.mailboxId,
				() => props.managedAvatarUrl,
			],
			() => {
				setManagedAvatar(props.hasManagedAvatar ?? false);
				setImageFailed(false);
				setAvatarVersion(0);
			},
			{ defer: true },
		),
	);

	createEffect(() => {
		const address = props.address;
		function onAvatarChanged(event: Event) {
			const detail = (
				event as CustomEvent<{ email?: string; hasAvatar?: boolean }>
			).detail;
			if (detail?.email === normalizeEmailAddress(address)) {
				setManagedAvatar(!!detail.hasAvatar);
				setAvatarVersion(Date.now());
			}
		}

		window.addEventListener(CONTACT_AVATAR_CHANGED_EVENT, onAvatarChanged);
		onCleanup(() =>
			window.removeEventListener(CONTACT_AVATAR_CHANGED_EVENT, onAvatarChanged),
		);
	});

	const avatarUrl = () => {
		if (props.managedAvatarUrl) return props.managedAvatarUrl;
		if (managedAvatar() && props.mailboxId)
			return getManagedContactAvatarUrl(
				props.mailboxId,
				props.address,
				avatarVersion(),
			);
		return null;
	};

	return (
		<span
			class={cn(
				"relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-neutral-200 text-sm font-semibold text-neutral-700",
				props.class,
			)}
			style={getAvatarColorStyle(
				normalizeEmailAddress(props.address) || props.name,
			)}
			aria-hidden
		>
			{getContactAvatarInitial(props.name, props.address)}
			<Show when={avatarUrl() && !imageFailed()}>
				<ProgressiveAvatarImage
					src={avatarUrl()!}
					alt=""
					class="absolute inset-0 h-full w-full object-cover"
					onError={() => {
						if (props.managedAvatarUrl) setImageFailed(true);
						else if (managedAvatar()) setManagedAvatar(false);
						else setImageFailed(true);
					}}
				/>
			</Show>
		</span>
	);
}
