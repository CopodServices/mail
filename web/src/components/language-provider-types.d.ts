import type { Locale } from "@/lib/i18n/types";
import type { Translator } from "@/lib/i18n/utils";

export type LanguageState = {
	/** Reactive: call it inside JSX or an effect. */
	locale: () => Locale;
	setLocale: (locale: Locale) => void;
	/** Reactive: calling it inside JSX or an effect re-runs on a language change. */
	t: Translator;
};
