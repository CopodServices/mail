import { useNavigate } from "@solidjs/router";
import { ChevronLeft, ChevronRight } from "lucide-solid";
import {
	createContext,
	createEffect,
	createSignal,
	onCleanup,
	Show,
	useContext,
} from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { apiFetch } from "@/lib/api/client";
import type { MessageNeighbors } from "@/lib/api/types";
import { messageHref } from "@/lib/mail-routes";
import type {
	MessageDetailNavigationContextValue,
	MessageDetailNavigationProps,
	MessageDetailNavigationProviderProps,
} from "./message-detail-navigation-types";

const NavigationContext = createContext<MessageDetailNavigationContextValue>();

export function MessageDetailNavigationProvider(
	props: MessageDetailNavigationProviderProps,
) {
	return (
		<NavigationContext.Provider
			value={{
				get folder() {
					return props.config.folder;
				},
				get folderId() {
					return props.config.folderId ?? null;
				},
				get hrefPrefix() {
					return props.config.hrefPrefix;
				},
			}}
		>
			{props.children}
		</NavigationContext.Provider>
	);
}

/**
 * The newer and older neighbours of the open message and its unread position,
 * read from the API one message at a time instead of the whole folder.
 */
export function MessageDetailNavigation(props: MessageDetailNavigationProps) {
	const { t } = useLanguage();
	const context = useContext(NavigationContext);
	const navigate = useNavigate();
	const mailbox = useSelectedMailbox();
	const [neighbors, setNeighbors] = createSignal<MessageNeighbors | null>(null);

	const folder = () => context?.folderId ?? context?.folder ?? null;
	createEffect(() => {
		const currentFolder = folder();
		const mailboxId = mailbox.selectedMailbox?.id;
		const messageId = props.messageId;
		const unread = props.unread;
		if (mailbox.isLoading || !currentFolder) return;
		let cancelled = false;
		onCleanup(() => {
			cancelled = true;
		});
		const params = new URLSearchParams({ folder: currentFolder });
		if (mailboxId) params.set("mailbox_id", mailboxId);
		// Opening the message marks it read; telling the API how the reader sees
		// it keeps the unread position from moving under them.
		if (unread) params.set("unread", "true");
		void apiFetch(`/api/messages/${messageId}/neighbors?${params.toString()}`)
			.then((response) => {
				if (!response.ok) throw new Error("Unable to load message navigation");
				return response.json() as Promise<{ data?: MessageNeighbors }>;
			})
			.then((payload) => {
				if (!cancelled) setNeighbors(payload.data ?? null);
			})
			.catch(() => {
				if (!cancelled) setNeighbors(null);
			});
	});

	const previousId = () => neighbors()?.previous_id ?? null;
	const nextId = () => neighbors()?.next_id ?? null;
	const totalUnread = () => neighbors()?.unread_total ?? 0;
	const unreadOrder = () => neighbors()?.unread_position ?? 0;

	return (
		<Show when={context}>
			{(ctx) => (
				<div class="ml-auto flex shrink-0 items-center gap-2 text-neutral-500">
					<Show when={totalUnread() > 0}>
						<span
							class="mr-2 hidden whitespace-nowrap text-xs @2xl:inline"
							aria-live="polite"
						>
							{t("message.nav.unreadPosition", {
								position: unreadOrder(),
								total: totalUnread(),
							})}
						</span>
					</Show>
					<Tooltip label={t("message.nav.newer")}>
						<Button
							type="button"
							variant="ghost"
							size="roundedSM"
							aria-label={t("message.nav.newer")}
							disabled={!previousId()}
							onClick={() => {
								const id = previousId();
								if (id) navigate(messageHref(ctx().hrefPrefix, id));
							}}
						>
							<ChevronLeft size={18} />
						</Button>
					</Tooltip>
					<Tooltip label={t("message.nav.older")}>
						<Button
							type="button"
							variant="ghost"
							size="roundedSM"
							aria-label={t("message.nav.older")}
							disabled={!nextId()}
							onClick={() => {
								const id = nextId();
								if (id) navigate(messageHref(ctx().hrefPrefix, id));
							}}
						>
							<ChevronRight size={18} />
						</Button>
					</Tooltip>
				</div>
			)}
		</Show>
	);
}
