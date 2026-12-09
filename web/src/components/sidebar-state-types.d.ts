import type { JSX } from "solid-js";

/** Read the fields where they are used (in JSX or an effect); they are getters. */
export type SidebarState = {
	minimal: boolean;
	width: number;
	userId: string | null;
	toggle(): void;
	setWidth(width: number): void;
	setForcedMinimal(minimal: boolean): void;
	mobile: boolean;
	mobileOpen: boolean;
};

export type SidebarProviderProps = {
	children: JSX.Element;
	expandedWidth?: number;
	mobileOverlay?: boolean;
};

export type SidebarHeaderProps = {
	href: string;
	label?: string;
};

export type SidebarScaffoldProps = {
	header: JSX.Element;
	footer?: JSX.Element;
	children: JSX.Element;
	class?: string;
};
