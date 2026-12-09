import { type JSX, splitProps } from "solid-js";
import { cn } from "@/lib/utils";

export type CheckboxProps = Omit<
	JSX.InputHTMLAttributes<HTMLInputElement>,
	"type"
>;

export function Checkbox(props: CheckboxProps) {
	const [local, rest] = splitProps(props, ["class"]);
	return (
		<input
			type="checkbox"
			class={cn(
				"h-4 w-4 shrink-0 rounded border-neutral-300 text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
				local.class,
			)}
			{...rest}
		/>
	);
}
