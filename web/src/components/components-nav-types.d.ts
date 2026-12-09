import type { JSX } from "solid-js";

/** A lucide-solid icon component. */
export type NavIcon = (props: {
	size?: number | string;
	class?: string;
	style?: JSX.CSSProperties | string;
}) => JSX.Element;

export type NavLink = {
	href?: string;
	label?: string;
	icon?: NavIcon;
	iconColor?: string;
	primary?: boolean;
	preloadMessages?: boolean;
	count?: number;
	onMessageDrop?: (messageIds: string[]) => void;
};
