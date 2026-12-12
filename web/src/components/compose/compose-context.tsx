import {
	type Accessor,
	createContext,
	createSignal,
	type ParentProps,
	useContext,
} from "solid-js";

export type ComposerView = "normal" | "minimized" | "expanded";

/** One open compose window. The object stays the same for the window's life. */
export type ComposerWindow = {
	key: number;
	/** The draft the window was opened on. */
	loadDraftId: string | null;
	/** The draft the window writes to, once there is one. */
	draftId: Accessor<string | null>;
	bindDraft: (id: string | null) => void;
	view: Accessor<ComposerView>;
	setView: (view: ComposerView) => void;
};

type OpenWindow = ComposerWindow & {
	/** Sets the view without making room, for the pass that makes it. */
	setRawView: (view: ComposerView) => void;
};

/** The fields are getters: read them where they are used so they stay reactive. */
type ComposeContextValue = {
	readonly windows: ComposerWindow[];
	openComposer: () => void;
	openDraftComposer: (draftId: string) => void;
	closeComposer: (key: number) => void;
};

const ComposeContext = createContext<ComposeContextValue>();

export function useCompose() {
	const ctx = useContext(ComposeContext);
	if (!ctx) throw new Error("useCompose must be used within ComposeProvider");
	return ctx;
}

const NORMAL_WIDTH = 520;
const MINIMIZED_WIDTH = 260;
const GAP = 12;
const MARGIN = 48;

export function ComposeProvider(props: ParentProps) {
	// Oldest first: the dock lays them out from the right.
	const [windows, setWindows] = createSignal<OpenWindow[]>([]);
	let nextKey = 0;

	/** Minimizes the oldest windows until the row fits, sparing `keep`. */
	function makeRoom(keep: OpenWindow) {
		const viewport = window.innerWidth;
		const width = (item: OpenWindow) =>
			Math.min(
				item.view() === "minimized" ? MINIMIZED_WIDTH : NORMAL_WIDTH,
				viewport - 32,
			) + GAP;
		for (const item of windows()) {
			const total = windows().reduce((sum, other) => sum + width(other), 0);
			if (total <= viewport - MARGIN) return;
			if (item !== keep && item.view() !== "minimized")
				item.setRawView("minimized");
		}
	}

	function open(draftId: string | null) {
		const existing = draftId
			? windows().find((item) => item.draftId() === draftId)
			: undefined;
		if (existing) {
			existing.setView("normal");
			return;
		}
		const [boundDraft, bindDraft] = createSignal(draftId);
		const [view, setRawView] = createSignal<ComposerView>("normal");
		const item: OpenWindow = {
			key: ++nextKey,
			loadDraftId: draftId,
			draftId: boundDraft,
			bindDraft,
			view,
			setRawView,
			setView: (next) => {
				setRawView(next);
				if (next === "normal") makeRoom(item);
			},
		};
		setWindows((current) => [...current, item]);
		makeRoom(item);
	}

	return (
		<ComposeContext.Provider
			value={{
				get windows() {
					return windows();
				},
				openComposer: () => open(null),
				openDraftComposer: (draftId) => open(draftId),
				closeComposer: (key) =>
					setWindows((current) => current.filter((item) => item.key !== key)),
			}}
		>
			{props.children}
		</ComposeContext.Provider>
	);
}
