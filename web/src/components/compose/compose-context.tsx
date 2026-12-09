import {
	createContext,
	createSignal,
	type ParentProps,
	useContext,
} from "solid-js";

/** The fields are getters: read them where they are used so they stay reactive. */
type ComposeContextValue = {
	readonly open: boolean;
	readonly draftId: string | null;
	openComposer: () => void;
	openDraftComposer: (draftId: string) => void;
	closeComposer: () => void;
};

const ComposeContext = createContext<ComposeContextValue>();

export function useCompose() {
	const ctx = useContext(ComposeContext);
	if (!ctx) throw new Error("useCompose must be used within ComposeProvider");
	return ctx;
}

export function ComposeProvider(props: ParentProps) {
	const [open, setOpen] = createSignal(false);
	const [draftId, setDraftId] = createSignal<string | null>(null);

	return (
		<ComposeContext.Provider
			value={{
				get open() {
					return open();
				},
				get draftId() {
					return draftId();
				},
				openComposer: () => {
					setDraftId(null);
					setOpen(true);
				},
				openDraftComposer: (nextDraftId) => {
					setDraftId(nextDraftId);
					setOpen(true);
				},
				closeComposer: () => {
					setOpen(false);
					setDraftId(null);
				},
			}}
		>
			{props.children}
		</ComposeContext.Provider>
	);
}
