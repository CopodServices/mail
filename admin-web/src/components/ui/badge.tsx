import { type JSX, splitProps } from "solid-js";
import { cn } from "@/lib/utils";

const tones = {
	neutral: "bg-neutral-100 text-neutral-700",
	green: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
	red: "bg-red-50 text-red-700 ring-red-600/20",
	amber: "bg-amber-50 text-amber-800 ring-amber-600/20",
	blue: "bg-blue-50 text-blue-700 ring-blue-600/20",
} as const;

export type Tone = keyof typeof tones;

export function Badge(
	props: JSX.HTMLAttributes<HTMLSpanElement> & { tone?: Tone },
) {
	const [local, rest] = splitProps(props, ["tone", "class"]);
	return (
		<span
			class={cn(
				"inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ring-transparent",
				tones[local.tone ?? "neutral"],
				local.class,
			)}
			{...rest}
		/>
	);
}
