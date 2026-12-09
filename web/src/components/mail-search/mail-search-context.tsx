import {
	createContext,
	createEffect,
	createSignal,
	on,
	onCleanup,
	type ParentProps,
	useContext,
} from "solid-js";
import type { MailSearchContextValue } from "./types";

const MailSearchContext = createContext<MailSearchContextValue>();

export function useMailSearch() {
	const ctx = useContext(MailSearchContext);
	if (!ctx)
		throw new Error("useMailSearch must be used within MailSearchProvider");
	return ctx;
}

const SEARCH_DEBOUNCE_MS = 250;

export function MailSearchProvider(props: ParentProps) {
	// `input` follows every keystroke; `query` is what lists fetch with, and
	// trails it slightly so a typed word costs one request instead of one per letter.
	const [input, setInput] = createSignal("");
	const [query, setQuery] = createSignal("");

	createEffect(
		on(input, (value) => {
			// Clearing the box should empty the list at once; typing waits for a pause.
			const delay = value.trim() ? SEARCH_DEBOUNCE_MS : 0;
			const timer = setTimeout(
				() => setQuery(value.trim() ? value : ""),
				delay,
			);
			onCleanup(() => clearTimeout(timer));
		}),
	);

	return (
		<MailSearchContext.Provider
			value={{
				get query() {
					return query();
				},
				get input() {
					return input();
				},
				setQuery: setInput,
			}}
		>
			{props.children}
		</MailSearchContext.Provider>
	);
}
