import type { JSX } from "solid-js";

export type TooltipProps = {
	label: null | string;
	children: JSX.Element;
	class?: string;
	placement?: "auto" | "right";
};

export type TooltipPosition = {
	left: number;
	top: number;
};
