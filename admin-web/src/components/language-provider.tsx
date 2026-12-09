import {
	createContext,
	createMemo,
	createSignal,
	onMount,
	type ParentProps,
	useContext,
} from "solid-js";
import {
	formatDateTime as formatDateTimeIn,
	formatNumber as formatNumberIn,
	formatRelative as formatRelativeIn,
} from "@/lib/format";
import type { Locale, Messages } from "@/lib/i18n/types";
import {
	createTranslator,
	DEFAULT_LOCALE,
	getDirection,
	LOCALE_COOKIE,
	loadMessages,
	resolveLocale,
	serializeLocaleCookie,
	type Translator,
} from "@/lib/i18n/utils";

type LanguageState = {
	locale: () => Locale;
	setLocale: (locale: Locale) => void;
	/** Reactive: calling it inside JSX or an effect re-runs on a language change. */
	t: Translator;
};

const LanguageContext = createContext<LanguageState>({
	locale: () => DEFAULT_LOCALE as Locale,
	setLocale: () => undefined,
	t: createTranslator(DEFAULT_LOCALE),
});

type Active = { locale: Locale; messages?: Partial<Messages> };

/**
 * English ships in the bundle; any other catalog is a static file fetched the
 * first time it is chosen. The saved language is read from the preference
 * cookie after mount, since the shell is static.
 */
export function LanguageProvider(props: ParentProps) {
	const [active, setActive] = createSignal<Active>({
		locale: DEFAULT_LOCALE as Locale,
	});
	const translator = createMemo(() =>
		createTranslator(active().locale, active().messages),
	);
	let latestRequest = 0;

	function setLocale(next: Locale) {
		const nextLocale = resolveLocale(next);
		const request = ++latestRequest;
		void loadMessages(nextLocale)
			.then((messages) => {
				if (request !== latestRequest) return;
				try {
					document.cookie = serializeLocaleCookie(
						nextLocale,
						window.location.protocol === "https:",
					);
				} catch {
					// Keep the in-memory preference when cookie storage is unavailable.
				}
				document.documentElement.lang = nextLocale;
				document.documentElement.dir = getDirection(nextLocale);
				setActive({ locale: nextLocale, messages });
			})
			.catch(() => undefined);
	}

	onMount(() => {
		const entry = document.cookie
			.split("; ")
			.find((row) => row.startsWith(`${LOCALE_COOKIE}=`));
		const saved = resolveLocale(entry?.slice(LOCALE_COOKIE.length + 1));
		if (saved !== DEFAULT_LOCALE) setLocale(saved);
	});

	const value: LanguageState = {
		locale: () => active().locale,
		setLocale,
		t: (key, vars) => translator()(key, vars),
	};

	return (
		<LanguageContext.Provider value={value}>
			{props.children}
		</LanguageContext.Provider>
	);
}

export function useLanguage() {
	return useContext(LanguageContext);
}

/** Dates, relative times and numbers in the active language. */
export function useFormat() {
	const { locale } = useLanguage();
	return {
		dateTime: (value: string | null | undefined) =>
			formatDateTimeIn(value, locale()),
		relative: (value: string | null | undefined) =>
			formatRelativeIn(value, undefined, locale()),
		number: (value: number | null | undefined) =>
			formatNumberIn(value, locale()),
	};
}
