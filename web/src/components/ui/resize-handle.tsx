import type { ResizeHandleProps } from "./resize-handle-types";

export function ResizeHandle(props: ResizeHandleProps) {
	let startX: number | null = null;

	function handlePointerDown(
		event: PointerEvent & { currentTarget: HTMLDivElement },
	) {
		if (event.button !== 0) return;
		startX = event.clientX;
		event.currentTarget.setPointerCapture(event.pointerId);
		props.onResizeStart?.();
		event.preventDefault();
	}

	function handlePointerMove(event: PointerEvent) {
		if (startX === null) return;
		props.onResize(event.clientX - startX);
	}

	function handlePointerEnd() {
		if (startX === null) return;
		startX = null;
		props.onResizeEnd?.();
	}

	return (
		<div
			role="separator"
			aria-label={props.label}
			aria-orientation="vertical"
			class="absolute inset-y-0 right-0 z-20 w-2 translate-x-1/2 cursor-col-resize touch-none"
			onPointerDown={handlePointerDown}
			onPointerMove={handlePointerMove}
			onPointerUp={handlePointerEnd}
			onPointerCancel={handlePointerEnd}
		/>
	);
}
