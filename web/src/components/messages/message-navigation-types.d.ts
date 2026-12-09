export type MessageNavigationState = {
	/** Reactive: read where used. */
	readonly progress: number | null;
	onNavigate(event: MouseEvent, markRead?: boolean): void;
};
