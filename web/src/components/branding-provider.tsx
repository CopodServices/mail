import {
	createContext,
	createSignal,
	onMount,
	type ParentProps,
	useContext,
} from "solid-js";
import type { BrandingContextValue } from "./branding-provider-types";
import { DEFAULT_BRANDING, fetchBranding } from "./branding-provider-utils";

const BrandingContext = createContext<BrandingContextValue>();

export function BrandingProvider(props: ParentProps) {
	const [branding, setBranding] = createSignal(DEFAULT_BRANDING);

	async function refreshBranding() {
		const nextBranding = await fetchBranding();
		const previous = branding();
		setBranding(nextBranding);
		if (document.title === "cPOD Mail" || document.title === previous.appName) {
			document.title = nextBranding.appName;
		}
	}

	onMount(() => {
		void refreshBranding();
	});

	// A getter-backed object keeps `useBranding().appName` reactive.
	const value = {
		get appName() {
			return branding().appName;
		},
		get hasCustomIcon() {
			return branding().hasCustomIcon;
		},
		get canCustomizeBranding() {
			return branding().canCustomizeBranding;
		},
		get iconUrl() {
			return "/icon-96.png";
		},
		refreshBranding,
	} as BrandingContextValue;

	return (
		<BrandingContext.Provider value={value}>
			{props.children}
		</BrandingContext.Provider>
	);
}

export function useBranding(): BrandingContextValue {
	return (
		useContext(BrandingContext) ?? {
			...DEFAULT_BRANDING,
			iconUrl: "/icon-96.png",
			refreshBranding: async () => undefined,
		}
	);
}
