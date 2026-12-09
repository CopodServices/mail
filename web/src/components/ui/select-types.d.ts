import type { JSX } from "solid-js";

export type SelectProps = JSX.SelectHTMLAttributes<HTMLSelectElement> & {
	containerClass?: string;
};
