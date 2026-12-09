import type { JSX } from "solid-js";

export type HeaderSearchProps = {
	value: string;
	onChange: (value: string) => void;
	label: string;
	placeholder?: string;
	onSubmit?: () => void;
	trailing?: JSX.Element;
	inputProps?: Record<string, string>;
};
