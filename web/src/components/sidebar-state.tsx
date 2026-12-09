import { useLocation } from "@solidjs/router";
import {
	createContext,
	createEffect,
	createSignal,
	on,
	onCleanup,
	onMount,
	useContext,
} from "solid-js";
import { readInitialColumnWidth } from "./column-width-preferences";
import { isMobileViewport, useIsMobile } from "./sidebar-mobile-utils";
import type { SidebarProviderProps, SidebarState } from "./sidebar-state-types";
import {
	readInitialSidebarMinimal,
	saveInitialSidebarMinimal,
	syncInitialSidebarWidth,
} from "./sidebar-state-utils";

const SidebarContext = createContext<SidebarState>({
	minimal: false,
	width: 260,
	userId: null,
	toggle: () => undefined,
	setWidth: () => undefined,
	setForcedMinimal: () => undefined,
	mobile: false,
	mobileOpen: false,
});

export function SidebarProvider(props: SidebarProviderProps) {
	const expandedWidth = () => props.expandedWidth ?? 260;
	const [minimal, setMinimal] = createSignal(false);
	const [forcedMinimal, setForcedMinimal] = createSignal(false);
	const [width, setWidth] = createSignal(expandedWidth());
	const [widthReady, setWidthReady] = createSignal(false);
	const location = useLocation();
	const mobile = useIsMobile();
	const [mobileOpen, setMobileOpen] = createSignal(false);
	// Overlay layouts have no minified rail on phones: the menu is either fully shown over the page or hidden.
	const overlay = () => (props.mobileOverlay ?? false) && mobile();

	createEffect(
		on([() => location.pathname, mobile], () => {
			setMobileOpen(false);
		}),
	);

	// Collapse on first load and after every navigation on phones, so the overlay never sticks open.
	createEffect(
		on([() => location.pathname, mobile], () => {
			if (mobile()) setMinimal(true);
		}),
	);

	createEffect(
		on(mobile, () => {
			if (!mobile()) setMinimal(readInitialSidebarMinimal());
		}),
	);

	onMount(() => {
		setMinimal(readInitialSidebarMinimal());
		setWidth(readInitialColumnWidth("sidebar", expandedWidth(), 200, 480));
		const frame = requestAnimationFrame(() => setWidthReady(true));
		onCleanup(() => cancelAnimationFrame(frame));
	});

	createEffect(() => {
		syncInitialSidebarWidth(width(), minimal());
	});

	function toggle() {
		if (overlay()) {
			setMobileOpen((current) => !current);
			return;
		}
		if (forcedMinimal()) {
			setForcedMinimal(false);
			setMinimal(false);
			if (!isMobileViewport()) saveInitialSidebarMinimal(false);
			return;
		}
		const next = !minimal();
		setMinimal(next);
		if (!isMobileViewport()) saveInitialSidebarMinimal(next);
	}

	const value: SidebarState = {
		get minimal() {
			return !overlay() && (minimal() || forcedMinimal());
		},
		get width() {
			return width();
		},
		userId: null,
		toggle,
		setWidth,
		setForcedMinimal,
		get mobile() {
			return overlay();
		},
		get mobileOpen() {
			return mobileOpen();
		},
	};

	return (
		<SidebarContext.Provider value={value}>
			<div
				class="h-full"
				style={{
					"--sidebar-width": widthReady()
						? `${minimal() || forcedMinimal() ? 72 : width()}px`
						: `var(--persisted-sidebar-width, ${expandedWidth()}px)`,
					"--sidebar-transition-duration": widthReady() ? "200ms" : "0ms",
				}}
			>
				{props.children}
			</div>
		</SidebarContext.Provider>
	);
}

export function useSidebar() {
	return useContext(SidebarContext);
}
