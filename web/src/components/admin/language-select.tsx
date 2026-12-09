import { For } from "solid-js";
import { Select } from "@/components/admin/ui/input";
import { useLanguage } from "@/components/language-provider";
import { type Locale, locales } from "@/lib/i18n/locales";

/** Picks the interface language; every label is the language's own name. */
export function LanguageSelect(props: { class?: string }) {
	const { locale, setLocale, t } = useLanguage();
	return (
		<Select
			class={props.class}
			aria-label={t("admin.nav.language")}
			value={locale()}
			onChange={(event) => setLocale(event.currentTarget.value as Locale)}
		>
			<For each={Object.entries(locales)}>
				{([code, entry]) => (
					<option value={code} selected={code === locale()}>
						{entry.label}
					</option>
				)}
			</For>
		</Select>
	);
}
