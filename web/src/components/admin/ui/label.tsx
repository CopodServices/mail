import { type JSX, splitProps } from "solid-js";
import { cn } from "@/lib/utils";

export function Label(props: JSX.LabelHTMLAttributes<HTMLLabelElement>) {
	const [local, rest] = splitProps(props, ["class"]);
	return (
		<label
			class={cn("text-sm font-medium text-neutral-800", local.class)}
			{...rest}
		/>
	);
}
