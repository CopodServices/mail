import { ChevronRight } from "lucide-solid";
import { createEffect, createSignal, type JSX, on } from "solid-js";
import { cn } from "@/lib/utils";
import { readStorage, writeStorage } from "./reorderable-list-utils";

/** Open/closed state of a menu section, remembered in localStorage. Starts open. */
export function useSectionOpen(
	storageKey: string | (() => string),
): [() => boolean, () => void] {
	const key = () =>
		typeof storageKey === "function" ? storageKey() : storageKey;
	const [open, setOpen] = createSignal(true);
	createEffect(
		on(key, (current) => {
			setOpen(readStorage(current, true));
		}),
	);
	function toggle() {
		writeStorage(key(), !open());
		setOpen(!open());
	}
	return [open, toggle];
}

/** Collapsible section label: small uppercase text behind a chevron that turns when the section opens. */
export function NavSectionHeader(props: {
	label: string;
	open: boolean;
	onToggle: () => void;
	children?: JSX.Element;
}) {
	return (
		<div class="mt-2 flex h-9 shrink-0 items-center justify-between gap-1 ml-3 mr-2 hover:bg-neutral-200/60 rounded-full pr-2">
			<button
				type="button"
				onClick={props.onToggle}
				aria-expanded={props.open}
				class="flex h-9 min-w-0 flex-1 items-center gap-2 pl-3 pr-3 text-left text-xs font-semibold uppercase tracking-wide text-neutral-500 max-md:text-sm"
			>
				<ChevronRight
					class={cn(
						"h-3.5 w-3.5 shrink-0 transition-transform",
						props.open && "rotate-90",
					)}
				/>
				<span class="truncate">{props.label}</span>
			</button>
			{props.children}
		</div>
	);
}
