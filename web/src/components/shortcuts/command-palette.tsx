import { CornerDownLeft, Search } from "lucide-solid";
import { createMemo, createSignal, For, onMount, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { CommandPaletteItem } from "./command-palette-item";
import {
	filterCommands,
	groupCommandsByCategory,
} from "./command-palette-utils";
import type { CommandItem } from "./types";

interface CommandPaletteProps {
	isOpen: boolean;
	onClose: () => void;
	commands: CommandItem[];
}

function CommandPaletteDialog(props: {
	onClose: () => void;
	commands: CommandItem[];
}) {
	const { t } = useLanguage();
	const [query, setQuery] = createSignal("");
	const [selectedIndex, setSelectedIndex] = createSignal(0);
	let input: HTMLInputElement | undefined;

	onMount(() => input?.focus());

	const filteredCommands = createMemo(() =>
		filterCommands(props.commands, query()),
	);

	const activeIndex = () =>
		Math.min(selectedIndex(), Math.max(0, filteredCommands().length - 1));

	const handleKeyDown = (e: KeyboardEvent) => {
		const count = filteredCommands().length;
		if (e.key === "ArrowDown") {
			e.preventDefault();
			setSelectedIndex((prev) => (prev + 1) % (count || 1));
		} else if (e.key === "ArrowUp") {
			e.preventDefault();
			setSelectedIndex((prev) => (prev - 1 + count) % (count || 1));
		} else if (e.key === "Enter") {
			e.preventDefault();
			const current = filteredCommands()[activeIndex()];
			if (current) {
				current.perform();
				props.onClose();
			}
		} else if (e.key === "Escape") {
			e.preventDefault();
			props.onClose();
		}
	};

	const grouped = createMemo(() =>
		Object.entries(groupCommandsByCategory(filteredCommands())),
	);

	return (
		<div class="fixed inset-0 z-50 flex items-start justify-center pt-24 px-4 bg-neutral-900/40 backdrop-blur-xs animate-in fade-in duration-100">
			<div class="fixed inset-0" onClick={props.onClose} aria-hidden="true" />
			<div
				class="relative w-full max-w-xl bg-white border border-neutral-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col z-10"
				onKeyDown={handleKeyDown}
			>
				{/* Search header */}
				<div class="flex items-center px-4 py-3.5 border-b border-neutral-100 gap-3">
					<Search class="w-5 h-5 text-neutral-400" />
					<input
						ref={input}
						type="text"
						value={query()}
						onInput={(e) => {
							setQuery(e.currentTarget.value);
							setSelectedIndex(0);
						}}
						placeholder={t("palette.placeholder")}
						class="w-full bg-transparent text-neutral-900 placeholder-neutral-400 text-[15px] focus:outline-none"
					/>
					<kbd class="px-2 py-0.5 text-xs font-semibold text-neutral-400 bg-neutral-100 border border-neutral-200 rounded-md shadow-2xs">
						ESC
					</kbd>
				</div>

				{/* Results */}
				<div class="max-h-80 overflow-y-auto p-2">
					<Show
						when={filteredCommands().length > 0}
						fallback={
							<div class="p-8 text-center text-sm text-neutral-400">
								{t("palette.noMatch", { query: query() })}
							</div>
						}
					>
						<For each={grouped()}>
							{([category, items]) => (
								<div class="mb-2 last:mb-0">
									<div class="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
										{t(`shortcut.category.${category}` as TranslationKey)}
									</div>
									<For each={items}>
										{(item) => {
											const index = () => filteredCommands().indexOf(item);
											return (
												<CommandPaletteItem
													item={item}
													isActive={index() === activeIndex()}
													onSelect={() => {
														item.perform();
														props.onClose();
													}}
													onHover={() => setSelectedIndex(index())}
												/>
											);
										}}
									</For>
								</div>
							)}
						</For>
					</Show>
				</div>

				{/* Footer */}
				<div class="px-4 py-2.5 bg-neutral-50 border-t border-neutral-100 flex items-center justify-between text-xs text-neutral-400">
					<div class="flex items-center gap-3">
						<span>
							<kbd class="px-1.5 py-0.5 bg-neutral-200 rounded mr-1 text-[10px]">
								↑↓
							</kbd>
							{t("palette.navigate")}
						</span>
						<span class="flex items-center">
							<CornerDownLeft class="w-3 h-3 mr-1 inline" />
							{t("palette.select")}
						</span>
					</div>
					<span class="text-[11px]">{t("palette.actions")}</span>
				</div>
			</div>
		</div>
	);
}

export function CommandPalette(props: CommandPaletteProps) {
	return (
		<Show when={props.isOpen}>
			<CommandPaletteDialog onClose={props.onClose} commands={props.commands} />
		</Show>
	);
}
