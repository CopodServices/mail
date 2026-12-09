import { createSignal, For, onCleanup, onMount } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import {
	isThemePreference,
	readThemePreference,
	saveThemePreference,
	THEME_CHANGED_EVENT,
	type ThemePreference,
} from "@/components/theme-utils";
import { Select } from "@/components/ui/select";
import { locales } from "@/lib/i18n/locales";
import type { Locale, TranslationKey } from "@/lib/i18n/types";

const OPTIONS: { value: ThemePreference; labelKey: TranslationKey }[] = [
	{ value: "system", labelKey: "settings.theme.system" },
	{ value: "light", labelKey: "settings.theme.light" },
	{ value: "dark", labelKey: "settings.theme.dark" },
];

/** The languages this client ships, in registry order, by their native name. */
const LOCALE_OPTIONS = (Object.keys(locales) as Locale[]).map((code) => ({
	code,
	label: locales[code].label,
}));

export function AppearanceSettings() {
	const { t, locale, setLocale } = useLanguage();
	const [preference, setPreference] = createSignal<ThemePreference>("system");

	onMount(() => {
		setPreference(readThemePreference());
		const sync = () => setPreference(readThemePreference());
		window.addEventListener(THEME_CHANGED_EVENT, sync);
		onCleanup(() => window.removeEventListener(THEME_CHANGED_EVENT, sync));
	});

	return (
		<div class="space-y-3">
			<label class="flex items-start gap-3 rounded-xl bg-neutral-50 p-4">
				<span class="flex-1">
					<span class="block text-sm font-medium text-neutral-900">
						{t("settings.theme.label")}
					</span>
					<span class="mt-1 block text-sm text-neutral-500">
						{t("settings.theme.description")}
					</span>
				</span>
				<Select
					aria-label={t("settings.theme.label")}
					class="py-1.5 text-sm text-neutral-900"
					onChange={(event) => {
						const next = event.currentTarget.value;
						if (!isThemePreference(next)) return;
						setPreference(next);
						saveThemePreference(next);
					}}
				>
					<For each={OPTIONS}>
						{(option) => (
							<option
								value={option.value}
								selected={preference() === option.value}
							>
								{t(option.labelKey)}
							</option>
						)}
					</For>
				</Select>
			</label>
			<label class="flex items-start gap-3 rounded-xl bg-neutral-50 p-4">
				<span class="flex-1">
					<span class="block text-sm font-medium text-neutral-900">
						{t("language.label")}
					</span>
				</span>
				<Select
					aria-label={t("language.label")}
					class="py-1.5 text-sm text-neutral-900"
					onChange={(event) => setLocale(event.currentTarget.value as Locale)}
				>
					<For each={LOCALE_OPTIONS}>
						{(option) => (
							<option value={option.code} selected={locale() === option.code}>
								{option.label}
							</option>
						)}
					</For>
				</Select>
			</label>
		</div>
	);
}
