import { X } from "lucide-solid";
import { HeaderSearch } from "@/components/header-search";
import { useLanguage } from "@/components/language-provider";
import { useShortcuts } from "@/components/shortcuts";
import { useMailSearch } from "./mail-search-context";

export function MailSearchInput() {
	const { t } = useLanguage();
	const search = useMailSearch();
	const shortcuts = useShortcuts();
	const showShortcutHints = () =>
		shortcuts.shortcutsEnabled && !shortcuts.shortcutsPreferenceLoading;

	return (
		<HeaderSearch
			value={search.input}
			onChange={search.setQuery}
			label={t("search.mail")}
			placeholder={
				showShortcutHints() ? t("search.mailHint") : t("search.mail")
			}
			inputProps={{ "data-mail-search-input": "" }}
			trailing={
				search.input ? (
					<button
						type="button"
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => search.setQuery("")}
						class="rounded-full p-1 text-neutral-500 hover:bg-blue-100 hover:text-neutral-800"
						aria-label={t("search.clear")}
					>
						<X class="h-4 w-4" />
					</button>
				) : showShortcutHints() ? (
					<button
						type="button"
						onClick={() => shortcuts.openCommandPalette()}
						class="hidden sm:flex items-center gap-1 px-2 py-0.5 text-xs font-medium text-neutral-500 bg-white/70 hover:bg-white border border-neutral-200/80 rounded-md shadow-2xs transition-colors"
						title={t("search.openPalette")}
					>
						<span class="text-[11px] font-mono">⌘K</span>
					</button>
				) : null
			}
		/>
	);
}
