import { A } from "@solidjs/router";
import { Check, ChevronDown, Inbox, Settings } from "lucide-solid";
import { createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { Skeleton } from "@/components/ui/skeleton";
import {
	getAccountInitial,
	getMailboxAddress,
	getMailboxName,
} from "./mailbox-selector-utils";

/**
 * Mailbox picker. The client has no accounts or sessions yet: it just switches
 * between the mailboxes the API exposes for this deployment.
 */
export function MailboxSelector() {
	const { t } = useLanguage();
	const mailbox = useSelectedMailbox();
	const [open, setOpen] = createSignal(false);
	let ref: HTMLDivElement | undefined;

	onMount(() => {
		function onPointerDown(event: PointerEvent) {
			if (!ref?.contains(event.target as Node)) setOpen(false);
		}
		document.addEventListener("pointerdown", onPointerDown);
		onCleanup(() => document.removeEventListener("pointerdown", onPointerDown));
	});

	const name = () =>
		mailbox.selectedMailbox ? getMailboxName(mailbox.selectedMailbox) : "";
	const address = () =>
		mailbox.selectedMailbox ? getMailboxAddress(mailbox.selectedMailbox) : "";

	return (
		<Show
			when={!(mailbox.isLoading && !mailbox.selectedMailbox)}
			fallback={<Skeleton class="h-9 w-9 rounded-full" />}
		>
			<div ref={ref} class="relative">
				<button
					type="button"
					onClick={() => setOpen((value) => !value)}
					class="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 transition-colors hover:bg-neutral-200"
					aria-label={t("account.openMenu")}
					aria-expanded={open()}
				>
					<span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
						{getAccountInitial(name() || address() || "M")}
					</span>
					<ChevronDown size={16} class="text-neutral-500" />
				</button>

				<Show when={open()}>
					<div class="absolute right-0 z-50 mt-2 w-72 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-lg">
						<div class="border-b border-neutral-100 px-4 py-3">
							<p class="truncate text-sm font-semibold text-neutral-900">
								{name()}
							</p>
							<p class="truncate text-xs text-neutral-500">{address()}</p>
						</div>
						<div class="max-h-72 overflow-y-auto">
							<For each={mailbox.mailboxes}>
								{(item) => (
									<button
										type="button"
										onClick={() => {
											mailbox.setSelectedMailbox(item);
											setOpen(false);
										}}
										class="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-neutral-50"
									>
										<Inbox size={16} class="shrink-0 text-neutral-400" />
										<span class="min-w-0 flex-1">
											<span class="block truncate text-sm text-neutral-900">
												{getMailboxName(item)}
											</span>
											<span class="block truncate text-xs text-neutral-500">
												{getMailboxAddress(item)}
											</span>
										</span>
										<Show when={item.id === mailbox.selectedMailbox?.id}>
											<Check size={16} class="shrink-0 text-blue-600" />
										</Show>
									</button>
								)}
							</For>
						</div>
						<A
							href="/settings/inbox"
							onClick={() => setOpen(false)}
							class="flex items-center gap-3 border-t border-neutral-100 px-4 py-3 text-sm text-neutral-700 hover:bg-neutral-50"
						>
							<Settings size={16} class="text-neutral-500" />
							{t("navigation.settings")}
						</A>
					</div>
				</Show>
			</div>
		</Show>
	);
}
