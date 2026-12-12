import {
	Archive,
	CalendarClock,
	Check,
	CircleAlert,
	Clock,
	Folder,
	Inbox,
	Mail,
	MailOpen,
	Send,
	ShieldAlert,
	Trash2,
	X,
} from "lucide-solid";
import { Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { useLanguage } from "@/components/language-provider";
import {
	getEmailDisplayName,
	splitEmailAddressList,
} from "@/lib/email/address";
import type { TranslationKey } from "@/lib/i18n/types";
import { dismissToast, leaving, TOAST_MS, toast } from "@/lib/toast";

const ICONS: Partial<Record<TranslationKey, typeof Check>> = {
	"compose.sent": Send,
	"compose.scheduled": CalendarClock,
	"toast.archived": Archive,
	"toast.deleted": Trash2,
	"toast.inbox": Inbox,
	"toast.moved": Folder,
	"toast.read": MailOpen,
	"toast.snoozed": Clock,
	"toast.spam": ShieldAlert,
	"toast.trashed": Trash2,
	"toast.unread": Mail,
	"toast.unsnoozed": Clock,
};

function names(list: string): string {
	return splitEmailAddressList(list).map(getEmailDisplayName).join(", ");
}

/** A confirmation, drawn as a notification card in the corner. */
export function Toaster() {
	const { t } = useLanguage();
	return (
		<div role="status" aria-live="polite">
			<Show when={toast()} keyed>
				{(current) => {
					const failed = current.key.includes(".error.");
					return (
						<div
							class={`pointer-events-auto relative overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xl ${leaving() ? "toast-leave" : "toast-enter"}`}
						>
							<div class="flex items-center gap-3 p-4">
								<div
									class={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${failed ? "bg-red-100 text-red-700" : "bg-blue-100 text-blue-700"}`}
								>
									<Dynamic
										component={
											failed ? CircleAlert : (ICONS[current.key] ?? Check)
										}
										class="h-5 w-5"
									/>
								</div>
								<div class="min-w-0 flex-1">
									<p class="text-sm font-semibold text-neutral-900">
										{t(current.key)}
									</p>
									<Show when={current.message}>
										{(message) => (
											<>
												<p class="mt-0.5 truncate text-sm text-neutral-800">
													{message().subject || t("list.noSubject")}
												</p>
												<p class="mt-1 truncate text-xs text-neutral-500">
													{message().direction === "outbound"
														? `${t("compose.to")}: ${names(message().to)}`
														: t("notification.from", {
																sender: names(message().from),
															})}
												</p>
											</>
										)}
									</Show>
									<Show when={current.count}>
										<p class="mt-0.5 text-sm text-neutral-800">
											{t("common.selectedCount", { count: current.count! })}
										</p>
									</Show>
								</div>
								<button
									type="button"
									onClick={dismissToast}
									class="rounded-full p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
								>
									<X class="h-4 w-4" />
									<span class="sr-only">{t("notification.dismiss")}</span>
								</button>
							</div>
							<div
								aria-hidden="true"
								class={`toast-timer h-0.5 ${failed ? "bg-red-500" : "bg-blue-600"}`}
								style={{ "animation-duration": `${TOAST_MS}ms` }}
							/>
						</div>
					);
				}}
			</Show>
		</div>
	);
}
