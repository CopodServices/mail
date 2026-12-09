import { A, useLocation, useNavigate } from "@solidjs/router";
import { createEffect, createSignal, on, onCleanup, Show } from "solid-js";
import { getMessageDragData } from "@/lib/messages/drag-utils";
import { cn } from "@/lib/utils";
import type { NavLink } from "./components-nav-types";
import {
	preloadMailboxPage,
	waitForNavigationProgress,
} from "./components-nav-utils";
import { useCompose } from "./compose/compose-context";
import { useSelectedMailbox } from "./mailbox-provider";
import { useSidebar } from "./sidebar-state";
import { Tooltip } from "./ui/tooltip";

type Props = {
	link: NavLink;
	iconClass?: string;
	labelClass?: string;
	wrap?: boolean;
};

function Count(props: { count: number | undefined; minimal: boolean }) {
	return (
		<Show when={typeof props.count === "number" && props.count > 0}>
			<Show
				when={props.minimal}
				fallback={
					<span class="ml-auto mr-3 rounded-full px-2 py-0.5 text-sm font-semibold text-neutral-700">
						{props.count! > 99 ? "99+" : props.count}
					</span>
				}
			>
				<span class="absolute -right-1 -top-1 min-w-4 rounded-full bg-blue-600 px-1 text-center text-[10px] font-semibold leading-4 text-white">
					{props.count! > 99 ? "99+" : props.count}
				</span>
			</Show>
		</Show>
	);
}

export function NavItem(props: Props) {
	const location = useLocation();
	const navigate = useNavigate();
	const compose = useCompose();
	const mailbox = useSelectedMailbox();
	const sidebar = useSidebar();
	const [dragOver, setDragOver] = createSignal(false);
	const [navigationProgress, setNavigationProgress] = createSignal<
		number | null
	>(null);

	createEffect(
		on(
			() => location.pathname,
			() => {
				if (navigationProgress() === null) return;
				setNavigationProgress(100);
				const timer = window.setTimeout(() => setNavigationProgress(null), 220);
				onCleanup(() => window.clearTimeout(timer));
			},
			{ defer: true },
		),
	);

	const link = () => props.link;
	const active = () => {
		const href = link().href;
		if (!href) return false;
		const [path, query] = href.split("?");
		if (query)
			return location.pathname === path && location.search === `?${query}`;
		return (
			location.pathname === href || location.pathname.startsWith(`${href}/`)
		);
	};
	const classes = () =>
		cn(
			"flex h-9 items-center gap-3 rounded-r-full text-sm text-neutral-700 transition-colors max-md:min-h-11 max-md:text-base",
			sidebar.minimal &&
				"relative mx-auto w-10 justify-center rounded-full px-0",
			active()
				? "bg-blue-100 text-blue-900 font-semibold"
				: "hover:bg-neutral-200/60",
			dragOver() && "bg-blue-50 text-blue-900 ring-1 ring-blue-200",
			link().primary &&
				"mb-3 h-12 w-fit rounded-2xl bg-blue-100 px-5 text-blue-950 shadow-sm hover:bg-blue-200",
			link().count && "font-semibold",
			link().primary && sidebar.minimal && "h-11 w-11 rounded-2xl px-0",
			props.wrap && !sidebar.minimal && "h-auto min-h-9 items-start py-2",
		);
	const dropProps = () =>
		link().onMessageDrop
			? {
					onDragOver: (event: DragEvent) => {
						event.preventDefault();
						if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
						setDragOver(true);
					},
					onDragLeave: () => setDragOver(false),
					onDrop: (event: DragEvent) => {
						const payload = event.dataTransfer
							? getMessageDragData(event.dataTransfer)
							: null;
						setDragOver(false);
						if (!payload) return;
						event.preventDefault();
						link().onMessageDrop?.(payload.messageIds);
					},
				}
			: {};

	async function go(event: MouseEvent) {
		const href = link().href!;
		if (
			!link().preloadMessages ||
			active() ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		)
			return;
		event.preventDefault();
		setNavigationProgress(12);
		const timer = window.setInterval(() => {
			setNavigationProgress((current) =>
				current === null ? 12 : Math.min(90, current + 8),
			);
		}, 80);
		try {
			await Promise.all([
				preloadMailboxPage(href, mailbox.selectedMailbox?.id),
				waitForNavigationProgress(),
			]);
			setNavigationProgress(100);
			await waitForNavigationProgress(160);
			navigate(href);
		} catch {
			setNavigationProgress(null);
		} finally {
			window.clearInterval(timer);
		}
	}

	const wrapTooltip = (child: () => import("solid-js").JSX.Element) => (
		<Show when={sidebar.minimal && link().label} fallback={child()}>
			<Tooltip label={link().label ?? null} placement="right" class="mx-auto">
				{child()}
			</Tooltip>
		</Show>
	);

	const composeButton = () => {
		const Icon = link().icon!;
		return (
			<button
				type="button"
				onClick={() => compose.openComposer()}
				class={cn(!sidebar.minimal && "ml-3", classes())}
				aria-label={sidebar.minimal ? link().label : undefined}
				{...dropProps()}
			>
				<Icon
					size={19}
					style={{ color: link().iconColor }}
					class={props.iconClass}
				/>
				<Show when={!sidebar.minimal}>
					<span
						class={cn(
							"flex-1",
							typeof link().count === "number" &&
								link().count! > 0 &&
								"font-semibold",
						)}
					>
						{link().label}
					</span>
				</Show>
				<Count count={link().count} minimal={sidebar.minimal} />
			</button>
		);
	};

	const navLink = () => {
		const Icon = link().icon!;
		return (
			<A
				href={link().href!}
				onClick={go}
				aria-label={sidebar.minimal ? link().label : undefined}
				class={cn(!sidebar.minimal && "pl-6", classes())}
				{...dropProps()}
			>
				<Icon
					style={{ color: link().iconColor }}
					size={16}
					class={cn(
						"max-md:h-5 max-md:w-5",
						props.wrap && !sidebar.minimal && "mt-0.5 shrink-0",
						props.iconClass,
					)}
				/>
				<Show when={!sidebar.minimal}>
					<span
						class={cn(
							"flex-1",
							props.wrap && "min-w-0 break-words leading-5 max-md:leading-6",
							props.labelClass,
							typeof link().count === "number" &&
								link().count! > 0 &&
								"font-semibold",
						)}
					>
						{link().label}
					</span>
				</Show>
				<Count count={link().count} minimal={sidebar.minimal} />
			</A>
		);
	};

	return (
		<Show when={link().href} fallback={<span class="flex-1" />}>
			<Show when={link().icon}>
				<Show
					when={link().href === "/compose"}
					fallback={
						<>
							<Show when={navigationProgress() !== null}>
								<div class="fixed inset-x-0 top-0 z-[120] h-1 bg-blue-100">
									<div
										class="h-full bg-blue-600 transition-[width] duration-100 ease-out"
										style={{ width: `${navigationProgress()}%` }}
									/>
								</div>
							</Show>
							{wrapTooltip(navLink)}
						</>
					}
				>
					{wrapTooltip(composeButton)}
				</Show>
			</Show>
		</Show>
	);
}
