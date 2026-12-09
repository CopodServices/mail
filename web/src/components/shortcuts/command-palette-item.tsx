import { Show } from "solid-js";
import type { CommandItem } from "./types";

interface CommandPaletteItemProps {
	item: CommandItem;
	isActive: boolean;
	onSelect: () => void;
	onHover: () => void;
}

export function CommandPaletteItem(props: CommandPaletteItemProps) {
	return (
		<button
			type="button"
			onClick={props.onSelect}
			onMouseEnter={props.onHover}
			class={`w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between transition-colors ${
				props.isActive
					? "bg-blue-600 text-white"
					: "text-neutral-800 hover:bg-neutral-100"
			}`}
		>
			<div class="flex items-center gap-3 min-w-0">
				<Show when={props.item.icon}>
					{(icon) => {
						const Icon = icon();
						return (
							<Icon
								class={`w-4 h-4 shrink-0 ${
									props.isActive ? "text-white" : "text-neutral-500"
								}`}
							/>
						);
					}}
				</Show>
				<div class="truncate">
					<span class="text-sm font-medium">{props.item.title}</span>
					<Show when={props.item.subtitle}>
						<span
							class={`ml-2 text-xs truncate ${
								props.isActive ? "text-blue-100" : "text-neutral-400"
							}`}
						>
							{props.item.subtitle}
						</span>
					</Show>
				</div>
			</div>
			<Show when={props.item.shortcut}>
				<kbd
					class={`text-xs px-2 py-0.5 rounded-md font-mono font-medium shrink-0 ${
						props.isActive
							? "bg-blue-700 text-blue-100"
							: "bg-neutral-100 text-neutral-500 border border-neutral-200"
					}`}
				>
					{props.item.shortcut}
				</kbd>
			</Show>
		</button>
	);
}
