import clsx from "clsx";
import { Menu } from "lucide-solid";
import { type JSX, Show } from "solid-js";
import { useLanguage } from "./language-provider";
import { useSidebar } from "./sidebar-state";

export function SidebarAside(props: { children: JSX.Element; class?: string }) {
	const sidebar = useSidebar();
	const hidden = () => sidebar.mobile && !sidebar.mobileOpen;

	return (
		<>
			<div
				onClick={() => sidebar.toggle()}
				aria-hidden="true"
				class={clsx(
					"fixed inset-0 z-[100] bg-black/40 transition-opacity duration-200 ease-out motion-reduce:transition-none md:hidden",
					sidebar.mobileOpen ? "opacity-100" : "pointer-events-none opacity-0",
				)}
			/>
			<aside
				aria-hidden={hidden()}
				prop:inert={hidden()}
				class={clsx(
					"fixed inset-y-0 left-0 z-[110] w-[min(85vw,300px)] min-h-0 min-w-0 bg-[#f6f8fc] transition-transform duration-200 ease-out motion-reduce:transition-none",
					"md:relative md:z-30 md:w-[var(--sidebar-width)] md:translate-x-0 md:shadow-none",
					sidebar.mobileOpen ? "translate-x-0 shadow-xl" : "-translate-x-full",
					props.class,
				)}
			>
				{props.children}
			</aside>
		</>
	);
}

export function MobileMenuButton(props: { class?: string }) {
	const { t } = useLanguage();
	const sidebar = useSidebar();
	return (
		<Show when={sidebar.mobile}>
			<button
				type="button"
				onClick={() => sidebar.toggle()}
				aria-label={t("navigation.openMenu")}
				aria-expanded={sidebar.mobileOpen}
				class={clsx(
					"flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-neutral-600 hover:bg-neutral-200 md:hidden",
					props.class,
				)}
			>
				<Menu size={20} />
			</button>
		</Show>
	);
}
