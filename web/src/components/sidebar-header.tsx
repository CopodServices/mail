import { A } from "@solidjs/router";
import { TextAlignJustify } from "lucide-solid";
import { Show } from "solid-js";
import { useBranding } from "./branding-provider";
import { useLanguage } from "./language-provider";
import { useSidebar } from "./sidebar-state";
import type { SidebarHeaderProps } from "./sidebar-state-types";
import { Tooltip } from "./ui/tooltip";

export function SidebarHeader(props: SidebarHeaderProps) {
	const { t } = useLanguage();
	const branding = useBranding();
	const sidebar = useSidebar();
	const toggleButton = () => (
		<button
			type="button"
			onClick={() => sidebar.toggle()}
			class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-neutral-600 hover:bg-neutral-200"
			aria-label={
				sidebar.minimal
					? t("navigation.expandMenu")
					: t("navigation.collapseMenu")
			}
		>
			<Show when={sidebar.minimal} fallback={<TextAlignJustify size={18} />}>
				<img src={branding.iconUrl} height={32} width={32} alt="" />
			</Show>
		</button>
	);
	return (
		<div
			class={`mb-3 flex h-10 items-center ${sidebar.minimal ? "" : "gap-2 px-1"}`}
		>
			<Show when={sidebar.minimal} fallback={toggleButton()}>
				<Tooltip label={t("navigation.expandMenu")} placement="right">
					{toggleButton()}
				</Tooltip>
			</Show>
			<Show when={!sidebar.minimal}>
				<A href={props.href} class="flex min-w-0 items-center gap-3">
					<img src={branding.iconUrl} height={32} width={32} alt="" />
					<span class="truncate text-lg font-semibold text-neutral-800">
						{props.label ?? branding.appName}
					</span>
				</A>
			</Show>
		</div>
	);
}
