import type { JSX } from "solid-js";

export type SwitchProps = Omit<
	JSX.ButtonHTMLAttributes<HTMLButtonElement>,
	"onChange" | "role"
> & {
	checked: boolean;
	onCheckedChange: (checked: boolean) => void;
};
