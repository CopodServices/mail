import { A } from "@solidjs/router";
import { Mail, X } from "lucide-solid";
import { useLanguage } from "@/components/language-provider";
import { getEmailDisplayName } from "@/lib/email/address";
import { messageHref } from "@/lib/mail-routes";
import type { NewMessagePopupProps } from "./new-message-popup-types";

export function NewMessagePopup(props: NewMessagePopupProps) {
	const { t } = useLanguage();
	return (
		<div class="fixed right-5 top-5 z-[100] w-[min(380px,calc(100vw-40px))] rounded-xl bg-white p-4 shadow-xl">
			<div class="flex items-start gap-3">
				<div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700">
					<Mail class="h-5 w-5" />
				</div>
				<A
					href={messageHref("/inbox", props.notification.messageId)}
					onClick={props.onDismiss}
					class="min-w-0 flex-1"
				>
					<p class="text-sm font-semibold text-neutral-900">
						{t("notification.newEmail")}
					</p>
					<p class="mt-0.5 truncate text-sm text-neutral-800">
						{props.notification.subject || t("list.noSubject")}
					</p>
					<p class="mt-1 truncate text-xs text-neutral-500">
						{t("notification.from", {
							sender:
								props.notification.fromName ??
								getEmailDisplayName(props.notification.from),
						})}
					</p>
				</A>
				<button
					type="button"
					onClick={props.onDismiss}
					class="rounded-full p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
				>
					<X class="h-4 w-4" />
					<span class="sr-only">{t("notification.dismiss")}</span>
				</button>
			</div>
		</div>
	);
}
