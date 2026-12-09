import {
	createContext,
	createSignal,
	onCleanup,
	onMount,
	type ParentProps,
	useContext,
} from "solid-js";
import {
	fetchMailboxOptions,
	SELECTED_MAILBOX_STORAGE_KEY,
} from "./mailbox-provider-utils";

export type MailboxOption = {
	id: string;
	domainId: string;
	localPart: string;
	hostname: string;
	displayName: string | null;
	signature?: string | null;
	/** Address every arriving message is copied to; null when forwarding is off. */
	forwardTo?: string | null;
	autoReplyEnabled?: boolean;
	autoReplySubject?: string;
	autoReplyBody?: string;
	hasAvatar?: boolean;
	type?: "personal" | "shared";
	permission?: "read_only" | "send_as" | "send_on_behalf" | "full_access";
	isPrimary?: boolean;
	senderAddresses?: string[];
};

/** The fields are getters: read them where they are used so they stay reactive. */
type MailboxContextValue = {
	readonly selectedMailbox: MailboxOption | null;
	setSelectedMailbox: (mb: MailboxOption | null) => void;
	readonly mailboxes: MailboxOption[];
	readonly isLoading: boolean;
};

const MailboxContext = createContext<MailboxContextValue>();

export function useSelectedMailbox() {
	const ctx = useContext(MailboxContext);
	if (!ctx)
		throw new Error("useSelectedMailbox must be used within MailboxProvider");
	return ctx;
}

export function MailboxProvider(props: ParentProps) {
	const [mailboxes, setMailboxes] = createSignal<MailboxOption[]>([]);
	const [selectedMailbox, setSelectedMailboxState] =
		createSignal<MailboxOption | null>(null);
	const [isLoading, setIsLoading] = createSignal(true);

	onMount(() => {
		let cancelled = false;
		onCleanup(() => {
			cancelled = true;
		});

		fetchMailboxOptions()
			.then((items) => {
				if (cancelled) return;
				setMailboxes(items);

				const storedId = localStorage.getItem(SELECTED_MAILBOX_STORAGE_KEY);
				if (storedId) {
					const found = items.find((mb) => mb.id === storedId);
					if (found) {
						setSelectedMailboxState(found);
						return;
					}
				}

				const primary = items.find((mb) => mb.isPrimary) ?? items[0] ?? null;
				if (primary) {
					setSelectedMailboxState(primary);
					localStorage.setItem(SELECTED_MAILBOX_STORAGE_KEY, primary.id);
				}
			})
			.catch(() => {})
			.finally(() => {
				if (!cancelled) setIsLoading(false);
			});
	});

	function setSelectedMailbox(mb: MailboxOption | null) {
		setSelectedMailboxState((current) =>
			current?.id === mb?.id ? current : mb,
		);
		if (mb) {
			setMailboxes((items) =>
				items.map((item) => (item.id === mb.id && item !== mb ? mb : item)),
			);
			localStorage.setItem(SELECTED_MAILBOX_STORAGE_KEY, mb.id);
		} else {
			localStorage.removeItem(SELECTED_MAILBOX_STORAGE_KEY);
		}
	}

	const value: MailboxContextValue = {
		get selectedMailbox() {
			return selectedMailbox();
		},
		setSelectedMailbox,
		get mailboxes() {
			return mailboxes();
		},
		get isLoading() {
			return isLoading();
		},
	};

	return (
		<MailboxContext.Provider value={value}>
			{props.children}
		</MailboxContext.Provider>
	);
}
