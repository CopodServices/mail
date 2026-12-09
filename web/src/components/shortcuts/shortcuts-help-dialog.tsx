import { Keyboard, X } from "lucide-solid";
import { For, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import type { TranslationKey } from "@/lib/i18n/types";
import type { ShortcutDefinition } from "./types";

interface ShortcutsHelpDialogProps {
	isOpen: boolean;
	onClose: () => void;
	shortcuts: ShortcutDefinition[];
}

// Puts a styled key badge where the translation has its {key} placeholder.
function withKey(text: string, key: string) {
	const [before, after = ""] = text.split("{key}");
	return (
		<>
			{before}
			<kbd class="px-1.5 py-0.5 bg-neutral-200 text-neutral-700 rounded font-mono">
				{key}
			</kbd>
			{after}
		</>
	);
}

export function ShortcutsHelpDialog(props: ShortcutsHelpDialogProps) {
	const { t } = useLanguage();

	const grouped = () =>
		Object.entries(
			props.shortcuts.reduce(
				(acc, item) => {
					if (!acc[item.category]) acc[item.category] = [];
					acc[item.category].push(item);
					return acc;
				},
				{} as Record<string, ShortcutDefinition[]>,
			),
		);

	const formatKey = (shortcut: ShortcutDefinition) => {
		const parts: string[] = [];
		if (shortcut.modifiers) {
			shortcut.modifiers.forEach((m) => {
				if (m === "ctrl") parts.push(t("shortcutsHelp.ctrl"));
				if (m === "meta") parts.push("⌘");
				if (m === "alt") parts.push("Alt");
				if (m === "shift") parts.push("Shift");
			});
		}
		parts.push(shortcut.key.toUpperCase());
		return parts.join(" + ");
	};

	return (
		<Show when={props.isOpen}>
			<div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/40 backdrop-blur-xs animate-in fade-in duration-100">
				<div class="fixed inset-0" onClick={props.onClose} aria-hidden="true" />
				<div class="relative w-full max-w-2xl bg-white border border-neutral-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col z-10 max-h-[85vh]">
					{/* Header */}
					<div class="flex items-center justify-between px-6 py-4 border-b border-neutral-100">
						<div class="flex items-center gap-2.5">
							<div class="p-1.5 bg-blue-50 text-blue-600 rounded-lg">
								<Keyboard class="w-5 h-5" />
							</div>
							<div>
								<h2 class="text-base font-semibold text-neutral-900">
									{t("shortcutsHelp.title")}
								</h2>
								<p class="text-xs text-neutral-400">
									{t("shortcutsHelp.subtitle")}
								</p>
							</div>
						</div>
						<button
							type="button"
							onClick={props.onClose}
							aria-label={t("shortcutsHelp.close")}
							class="text-neutral-400 hover:text-neutral-700 p-1.5 rounded-lg hover:bg-neutral-100 transition-colors"
						>
							<X class="w-5 h-5" />
						</button>
					</div>

					{/* Categories */}
					<div class="overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
						<For each={grouped()}>
							{([category, items]) => (
								<div class="space-y-3">
									<h3 class="text-xs font-semibold uppercase tracking-wider text-neutral-400 border-b border-neutral-100 pb-1.5">
										{t(`shortcut.category.${category}` as TranslationKey)}
									</h3>
									<div class="space-y-2">
										<For each={items}>
											{(item) => (
												<div class="flex items-center justify-between text-sm">
													<span class="text-neutral-700">{item.label}</span>
													<kbd class="px-2 py-0.5 text-xs font-mono font-medium text-neutral-600 bg-neutral-100 border border-neutral-200 rounded-md shadow-2xs">
														{formatKey(item)}
													</kbd>
												</div>
											)}
										</For>
									</div>
								</div>
							)}
						</For>
					</div>

					{/* Footer */}
					<div class="px-6 py-3 bg-neutral-50 border-t border-neutral-100 flex items-center justify-between text-xs text-neutral-400">
						<span>
							{withKey(t("shortcutsHelp.pressToToggle", { key: "{key}" }), "?")}
						</span>
						<span>
							{withKey(
								t("shortcutsHelp.pressToClose", { key: "{key}" }),
								"ESC",
							)}
						</span>
					</div>
				</div>
			</div>
		</Show>
	);
}
