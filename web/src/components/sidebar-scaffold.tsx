import { Show } from "solid-js";
import { cn } from "@/lib/utils";
import { useSidebar } from "./sidebar-state";
import type { SidebarScaffoldProps } from "./sidebar-state-types";

// Header and footer stay put; only the middle scrolls. The padding inside the scroller
// matches the mask's fade length, so nothing looks faded until content actually scrolls under it.
export function SidebarScaffold(props: SidebarScaffoldProps) {
	const sidebar = useSidebar();
	return (
		<nav class={cn("flex h-full min-h-0 flex-col", props.class)}>
			<div class="shrink-0 px-3 pt-4">{props.header}</div>
			<div
				class={cn(
					"flex min-h-0 flex-1 flex-col gap-px overflow-y-auto [&>*]:shrink-0 overscroll-contain py-3",
					sidebar.minimal ? "px-3" : "pr-3",
					"[scrollbar-gutter:stable] [mask-image:linear-gradient(to_bottom,transparent,black_12px,black_calc(100%-12px),transparent)]",
				)}
			>
				{props.children}
			</div>
			<Show when={props.footer}>
				<div class="shrink-0 px-3 pb-3">{props.footer}</div>
			</Show>
		</nav>
	);
}
