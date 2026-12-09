import { type JSX, splitProps } from "solid-js";
import { cn } from "@/lib/utils";

export function Input(props: JSX.InputHTMLAttributes<HTMLInputElement>) {
	const [local, rest] = splitProps(props, ["class"]);
	return (
		<input
			class={cn(
				"flex h-9 w-full rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-sm placeholder:text-neutral-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 disabled:cursor-not-allowed disabled:opacity-50",
				local.class,
			)}
			{...rest}
		/>
	);
}

export function Select(props: JSX.SelectHTMLAttributes<HTMLSelectElement>) {
	const [local, rest] = splitProps(props, ["class"]);
	return (
		<select
			class={cn(
				"h-9 rounded-lg border border-neutral-200 bg-white px-2.5 text-sm focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20",
				local.class,
			)}
			{...rest}
		/>
	);
}
