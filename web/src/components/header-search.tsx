import clsx from "clsx";
import { Search } from "lucide-solid";
import { createEffect, createSignal, on } from "solid-js";
import { Input } from "@/components/ui/input";
import type { HeaderSearchProps } from "./header-search-types";

// The header search shared by every layout. On phones it is an icon beside the menu button
// until tapped, then covers the header at full width; the wrapper still fills the row so
// whatever follows it stays pushed to the right.
export function HeaderSearch(props: HeaderSearchProps) {
	const [expanded, setExpanded] = createSignal(false);
	let input: HTMLInputElement | undefined;

	createEffect(
		on(expanded, (isExpanded) => {
			if (isExpanded) input?.focus();
		}),
	);

	return (
		<div class="flex min-w-0 flex-1 items-center">
			<button
				type="button"
				onClick={() => setExpanded(true)}
				aria-label={props.label}
				class={clsx(
					"flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-neutral-200 md:hidden",
					props.value ? "bg-blue-100 text-blue-700" : "text-neutral-600",
					expanded() && "hidden",
				)}
			>
				<Search class="h-5 w-5" />
			</button>
			<form
				role="search"
				onSubmit={(event) => {
					event.preventDefault();
					props.onSubmit?.();
				}}
				class={clsx(
					"h-12 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-[#eaf1fb] px-4 text-neutral-600 focus-within:ring-2 focus-within:ring-blue-500/30 transition-all md:flex",
					expanded()
						? "flex max-md:fixed max-md:inset-x-2 max-md:top-2 max-md:z-[60] max-md:shadow-md"
						: "max-md:hidden",
				)}
			>
				<Search class="h-5 w-5 shrink-0" />
				<Input
					ref={input}
					{...props.inputProps}
					onBlur={() => setExpanded(false)}
					value={props.value}
					onInput={(event) => props.onChange(event.currentTarget.value)}
					aria-label={props.label}
					placeholder={props.placeholder ?? props.label}
					class="h-full min-w-0 flex-1 bg-transparent text-[15px] text-neutral-800 outline-none! shadow-none! border-none! placeholder:text-neutral-500"
				/>
				{props.trailing}
			</form>
		</div>
	);
}
