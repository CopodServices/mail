import {
	createEffect,
	createMemo,
	createSignal,
	For,
	Index,
	on,
	onCleanup,
	Show,
} from "solid-js";
import { Portal } from "solid-js/web";
import { cn } from "@/lib/utils";
import type {
	ReorderableDrag,
	ReorderableDropTarget,
	ReorderableLayout,
	ReorderableListProps,
} from "./reorderable-list-types";
import {
	moveItem,
	readStorage,
	resolveLayout,
	writeStorage,
} from "./reorderable-list-utils";

const HOLD_MS = 350;
const CANCEL_DISTANCE = 6;

// Press and hold an item, then drag it. A ghost follows the pointer and a blue line marks where
// it will land; nothing moves until you let go. Lists can hand items to each other through the
// `before` row between them.
export function ReorderableList(props: ReorderableListProps) {
	const enabled = () => props.enabled ?? true;
	const [stored, setStored] = createSignal<ReorderableLayout>({});
	const [drag, setDrag] = createSignal<ReorderableDrag | null>(null);
	const [target, setTarget] = createSignal<ReorderableDropTarget | null>(null);
	let container: HTMLDivElement | undefined;
	let hold: { timer: number; x: number; y: number } | null = null;
	let suppressClick = false;

	createEffect(
		on(
			() => props.storageKey,
			(key) => setStored(readStorage<ReorderableLayout>(key, {})),
		),
	);

	const layout = createMemo(() =>
		resolveLayout(
			Object.fromEntries(
				props.lists.map((list) => [list.id, list.items.map((item) => item.id)]),
			),
			stored(),
		),
	);
	const nodes = createMemo(
		() =>
			new Map(
				props.lists.flatMap((list) =>
					list.items.map((item) => [item.id, item.render] as const),
				),
			),
	);

	const dragId = createMemo(() => drag()?.id ?? null);
	createEffect(() => {
		const id = dragId();
		if (!id) return;
		const root = container;
		if (!root) return;

		function locate(y: number): ReorderableDropTarget | null {
			const rows = Array.from(
				root!.querySelectorAll<HTMLElement>(
					"[data-reorder-id], [data-reorder-boundary]",
				),
			);
			if (rows.length === 0) return null;
			const current = layout();
			const hit =
				rows.find((row) => {
					const rect = row.getBoundingClientRect();
					return y >= rect.top && y <= rect.bottom;
				}) ??
				(y < rows[0].getBoundingClientRect().top
					? rows[0]
					: rows[rows.length - 1]);
			const rect = hit.getBoundingClientRect();
			const upper = y < rect.top + rect.height / 2 || y < rect.top;
			const boundaryList = hit.dataset.reorderBoundary;
			if (boundaryList !== undefined) {
				const listIds = Object.keys(current);
				const index = listIds.indexOf(boundaryList);
				if (upper)
					return {
						listId: listIds[Math.max(0, index - 1)],
						beforeId: null,
						lineY: rect.top,
					};
				return {
					listId: boundaryList,
					beforeId: current[boundaryList]?.[0] ?? null,
					lineY: rect.bottom,
				};
			}
			const rowId = hit.dataset.reorderId!;
			const listId = hit.dataset.reorderList!;
			if (upper) return { listId, beforeId: rowId, lineY: rect.top };
			const ids = current[listId];
			return {
				listId,
				beforeId: ids[ids.indexOf(rowId) + 1] ?? null,
				lineY: rect.bottom,
			};
		}

		const onMove = (event: PointerEvent) => {
			setDrag((current) => current && { ...current, pointerY: event.clientY });
			const next = locate(event.clientY);
			setTarget((current) =>
				current &&
				next &&
				current.listId === next.listId &&
				current.beforeId === next.beforeId &&
				current.lineY === next.lineY
					? current
					: next,
			);
		};
		const end = (commit: boolean) => {
			suppressClick = true;
			window.setTimeout(() => {
				suppressClick = false;
			}, 0);
			const drop = target();
			if (commit && drop) {
				const next = moveItem(layout(), id, drop.listId, drop.beforeId);
				setStored(next);
				writeStorage(props.storageKey, next);
			}
			setDrag(null);
			setTarget(null);
		};
		const onUp = () => end(true);
		const onCancel = () => end(false);
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") end(false);
		};
		// Once holding, a touch drag must not scroll the menu.
		const blockScroll = (event: TouchEvent) => event.preventDefault();
		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onUp);
		window.addEventListener("pointercancel", onCancel);
		window.addEventListener("keydown", onKey);
		document.addEventListener("touchmove", blockScroll, { passive: false });
		onCleanup(() => {
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
			window.removeEventListener("pointercancel", onCancel);
			window.removeEventListener("keydown", onKey);
			document.removeEventListener("touchmove", blockScroll);
		});
	});

	onCleanup(() => {
		if (hold) window.clearTimeout(hold.timer);
	});

	function cancelHold() {
		if (!hold) return;
		window.clearTimeout(hold.timer);
		hold = null;
	}

	function startHold(
		event: PointerEvent & { currentTarget: HTMLDivElement },
		id: string,
	) {
		if (!enabled() || event.button !== 0) return;
		cancelHold();
		const element = event.currentTarget;
		const { clientX, clientY } = event;
		const timer = window.setTimeout(() => {
			hold = null;
			const rect = element.getBoundingClientRect();
			const listRect = container?.getBoundingClientRect();
			setDrag({
				id,
				left: rect.left,
				width: rect.width,
				height: rect.height,
				offsetY: clientY - rect.top,
				pointerY: clientY,
				listLeft: listRect?.left ?? rect.left,
				listWidth: listRect?.width ?? rect.width,
			});
		}, HOLD_MS);
		hold = { timer, x: clientX, y: clientY };
	}

	function moveHold(event: PointerEvent) {
		const current = hold;
		if (
			current &&
			Math.hypot(event.clientX - current.x, event.clientY - current.y) >
				CANCEL_DISTANCE
		)
			cancelHold();
	}

	return (
		<div
			ref={container}
			class={cn("flex shrink-0 flex-col gap-px", drag() && "select-none")}
		>
			<Index each={props.lists}>
				{(list) => {
					const shown = () => {
						const spec = list();
						const ordered = layout()[spec.id] ?? [];
						return spec.hidden
							? []
							: spec.visibleIds
								? spec.visibleIds(ordered)
								: ordered;
					};
					return (
						<div class="contents">
							<Show when={list().before}>
								<div data-reorder-boundary={list().id}>{list().before}</div>
							</Show>
							<For each={shown()}>
								{(id) => (
									<div
										data-reorder-id={id}
										data-reorder-list={list().id}
										onPointerDown={(event) => startHold(event, id)}
										onPointerMove={moveHold}
										onPointerUp={cancelHold}
										onPointerCancel={cancelHold}
										onDragStart={(event) => event.preventDefault()}
										onContextMenu={(event) => {
											if (hold || drag()) event.preventDefault();
										}}
										on:click={{
											capture: true,
											handleEvent(event: Event) {
												if (suppressClick) {
													event.preventDefault();
													event.stopPropagation();
												}
											},
										}}
										class={cn("shrink-0", dragId() === id && "opacity-40")}
									>
										{nodes().get(id)?.()}
									</div>
								)}
							</For>
						</div>
					);
				}}
			</Index>
			<Show when={drag() && target()}>
				<Portal>
					<div
						aria-hidden="true"
						class="pointer-events-none fixed z-[300] h-0.5 rounded-full bg-blue-600"
						style={{
							left: `${drag()!.listLeft}px`,
							width: `${drag()!.listWidth}px`,
							top: `${target()!.lineY - 1}px`,
						}}
					/>
				</Portal>
			</Show>
			<Show when={drag()}>
				{(current) => (
					<Portal>
						<div
							aria-hidden="true"
							class="pointer-events-none fixed z-[301] cursor-grabbing overflow-hidden rounded-r-full bg-white opacity-90 shadow-lg ring-1 ring-neutral-200"
							style={{
								left: `${current().left}px`,
								width: `${current().width}px`,
								top: `${current().pointerY - current().offsetY}px`,
							}}
						>
							{nodes().get(current().id)?.()}
						</div>
					</Portal>
				)}
			</Show>
		</div>
	);
}
