import { A, useLocation } from "@solidjs/router";
import { For } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { cn } from "@/lib/utils";
import { SectionNavSheet } from "../section-nav-sheet";
import {
	isActiveSettingsPath,
	settingsNavSections,
} from "./settings-nav-utils";

export function SettingsNav() {
	const { t } = useLanguage();
	const location = useLocation();
	const currentItem = () =>
		settingsNavSections
			.flatMap((section) => section.items)
			.find((item) => isActiveSettingsPath(location.pathname, item.href));
	const currentLabel = () =>
		t(currentItem()?.labelKey ?? "settings.nav.settings");

	return (
		<SectionNavSheet
			title={t("settings.nav.menu")}
			label={currentLabel()}
			class="w-full px-4 py-4 md:min-h-full md:w-64 md:border-r md:border-blue-100/70 md:py-10"
		>
			<div class="sticky top-6 space-y-7">
				<For each={settingsNavSections}>
					{(section) => (
						<div class="space-y-3">
							<h2 class="px-4 text-xs font-semibold uppercase tracking-wide text-neutral-500">
								{t(section.labelKey)}
							</h2>
							<nav class="space-y-px">
								<For each={section.items}>
									{(item) => (
										<A
											href={item.href}
											class={cn(
												"block rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
												isActiveSettingsPath(location.pathname, item.href)
													? "bg-blue-100 text-blue-900"
													: "text-neutral-600 hover:bg-white/70 hover:text-neutral-900",
											)}
										>
											{t(item.labelKey)}
										</A>
									)}
								</For>
							</nav>
						</div>
					)}
				</For>
			</div>
		</SectionNavSheet>
	);
}
