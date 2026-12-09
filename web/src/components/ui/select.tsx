import { splitProps } from "solid-js";
import { cn } from "@/lib/utils";
import type { SelectProps } from "./select-types";

export function Select(props: SelectProps) {
	const [local, rest] = splitProps(props, ["class", "containerClass"]);
	return (
		<span
			class={cn(
				"rounded-lg border border-neutral-200 px-2 inline-flex",
				local.containerClass,
			)}
		>
			<select
				class={cn(
					"flex w-full rounded-md bg-transparent focus-visible:border-blue-600 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
					local.class,
				)}
				{...rest}
			/>
		</span>
	);
}
