import { type JSX, splitProps } from "solid-js";
import { cn } from "@/lib/utils";

export function Card(props: JSX.HTMLAttributes<HTMLDivElement>) {
	const [local, rest] = splitProps(props, ["class"]);
	return (
		<div
			class={cn("rounded-xl border border-neutral-200 bg-white", local.class)}
			{...rest}
		/>
	);
}
