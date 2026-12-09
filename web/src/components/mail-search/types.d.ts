/** The fields are getters: read them where they are used so they stay reactive. */
export type MailSearchContextValue = {
	/** Debounced value lists fetch with. */
	readonly query: string;
	/** Live value of the search box. */
	readonly input: string;
	setQuery: (query: string) => void;
};
