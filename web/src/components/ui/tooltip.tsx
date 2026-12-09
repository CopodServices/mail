import { createEffect, createSignal, on, onCleanup, Show } from "solid-js";
import { Portal } from "solid-js/web";
import { cn } from "@/lib/utils";
import type { TooltipPosition, TooltipProps } from "./tooltip-types";
import { getTooltipPosition } from "./tooltip-utils";

export function Tooltip(props: TooltipProps) {
	const [open, setOpen] = createSignal(false);
	const [position, setPosition] = createSignal<TooltipPosition | null>(null);
	let trigger: HTMLSpanElement | undefined;
	let tooltip: HTMLSpanElement | undefined;

	createEffect(
		on(
			() => [open(), props.label, props.placement] as const,
			([isOpen]) => {
				if (!isOpen) {
					setPosition(null);
					return;
				}
				const update = () => {
					if (!trigger || !tooltip) return;
					setPosition(
						getTooltipPosition(trigger, tooltip, props.placement ?? "auto"),
					);
				};
				queueMicrotask(update);
				window.addEventListener("resize", update);
				window.addEventListener("scroll", update, true);
				onCleanup(() => {
					window.removeEventListener("resize", update);
					window.removeEventListener("scroll", update, true);
				});
			},
		),
	);

	return (
		<Show when={props.label} fallback={props.children}>
			<span
				ref={trigger}
				class={cn("inline-flex", props.class)}
				onFocusIn={() => setOpen(true)}
				onFocusOut={() => setOpen(false)}
				onMouseEnter={() => setOpen(true)}
				onMouseLeave={() => setOpen(false)}
				on:click={{
					capture: true,
					handleEvent() {
						setOpen(false);
						if (document.activeElement instanceof HTMLElement)
							document.activeElement.blur();
					},
				}}
			>
				{props.children}
				<Show when={open()}>
					<Portal>
						<span
							ref={tooltip}
							role="tooltip"
							class="pointer-events-none fixed z-[100] max-w-[min(20rem,calc(100vw-1rem))] rounded-md bg-neutral-900 px-2 py-1 text-center text-xs font-medium text-white shadow-lg"
							style={{
								left: `${position()?.left ?? 0}px`,
								top: `${position()?.top ?? 0}px`,
								visibility: position() ? "visible" : "hidden",
							}}
						>
							{props.label}
						</span>
					</Portal>
				</Show>
			</span>
		</Show>
	);
}
