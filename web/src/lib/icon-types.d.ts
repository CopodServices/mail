import type { JSX } from "solid-js";

/** A lucide-solid icon component. */
export type LucideIcon = (props: {
	size?: number | string;
	class?: string;
	style?: JSX.CSSProperties | string;
	"stroke-width"?: number | string;
}) => JSX.Element;
