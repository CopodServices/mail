import clsx from "clsx";
import { createSignal, type JSX, Show } from "solid-js";
import type { LucideIcon } from "@/lib/icon-types";

type SwipeAction = {
	label: string;
	icon: LucideIcon;
	class: string;
	onTrigger: () => void;
};

type SwipeableRowProps = {
	children: JSX.Element;
	// Revealed when dragging left to right.
	startAction: SwipeAction;
	// Revealed when dragging right to left.
	endAction: SwipeAction;
	disabled?: boolean;
};

const COMMIT_DISTANCE = 88;
const INTENT_DISTANCE = 10;

// Touch-only swipe gestures; vertical scrolling stays with the browser via touch-action: pan-y.
export function SwipeableRow(props: SwipeableRowProps) {
	const [offset, setOffset] = createSignal(0);
	const [dragging, setDragging] = createSignal(false);
	let gesture: {
		x: number;
		y: number;
		active: boolean;
		id: number;
	} | null = null;
	let swiped = false;

	function onPointerDown(event: PointerEvent) {
		if (props.disabled || event.pointerType === "mouse") return;
		gesture = {
			x: event.clientX,
			y: event.clientY,
			active: false,
			id: event.pointerId,
		};
		swiped = false;
	}

	function onPointerMove(
		event: PointerEvent & { currentTarget: HTMLDivElement },
	) {
		const current = gesture;
		if (!current || current.id !== event.pointerId) return;
		const dx = event.clientX - current.x;
		const dy = event.clientY - current.y;
		if (!current.active) {
			if (Math.abs(dy) > INTENT_DISTANCE && Math.abs(dy) > Math.abs(dx)) {
				gesture = null;
				return;
			}
			if (Math.abs(dx) < INTENT_DISTANCE) return;
			current.active = true;
			setDragging(true);
			event.currentTarget.setPointerCapture(event.pointerId);
		}
		setOffset(dx);
	}

	function finish(event: PointerEvent) {
		const current = gesture;
		if (!current || current.id !== event.pointerId) return;
		gesture = null;
		if (!current.active) return;
		swiped = true;
		setDragging(false);
		const dx = event.clientX - current.x;
		setOffset(0);
		if (event.type !== "pointercancel") {
			if (dx >= COMMIT_DISTANCE) props.startAction.onTrigger();
			else if (dx <= -COMMIT_DISTANCE) props.endAction.onTrigger();
		}
	}

	const action = () =>
		offset() > 0 ? props.startAction : offset() < 0 ? props.endAction : null;
	const armed = () => Math.abs(offset()) >= COMMIT_DISTANCE;

	return (
		<div class="relative overflow-hidden">
			<Show when={action()}>
				{(current) => {
					const Icon = () => current().icon;
					return (
						<div
							aria-hidden="true"
							class={clsx(
								"absolute inset-0 flex items-center px-6 text-white",
								offset() > 0 ? "justify-start" : "justify-end",
								current().class,
							)}
						>
							<span
								class={clsx(
									"flex items-center gap-2 text-sm font-medium transition-transform",
									armed() && "scale-110",
								)}
							>
								{(() => {
									const Component = Icon();
									return <Component class="h-5 w-5" />;
								})()}
								{current().label}
							</span>
						</div>
					);
				}}
			</Show>
			<div
				onPointerDown={onPointerDown}
				onPointerMove={onPointerMove}
				onPointerUp={finish}
				onPointerCancel={finish}
				on:click={{
					capture: true,
					handleEvent(event: Event) {
						if (!swiped) return;
						swiped = false;
						event.preventDefault();
						event.stopPropagation();
					},
				}}
				class={clsx(
					"relative bg-white",
					!dragging() &&
						"transition-transform duration-200 ease-out motion-reduce:transition-none",
				)}
				style={{
					transform: offset() ? `translateX(${offset()}px)` : undefined,
					"touch-action": "pan-y",
				}}
			>
				{props.children}
			</div>
		</div>
	);
}
