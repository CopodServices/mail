import { type Accessor, createEffect, onCleanup } from "solid-js";

/**
 * Closes a hand-rolled popup when the pointer lands outside `container` or
 * Escape is pressed. Listens only while the popup is open.
 */
export function useDismiss(
	open: Accessor<boolean>,
	close: () => void,
	container: Accessor<HTMLElement | undefined>,
) {
	createEffect(() => {
		if (!open()) return;
		function onPointerDown(event: PointerEvent) {
			const el = container();
			if (el && event.target instanceof Node && !el.contains(event.target)) {
				close();
			}
		}
		function onKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") close();
		}
		document.addEventListener("pointerdown", onPointerDown);
		document.addEventListener("keydown", onKeyDown);
		onCleanup(() => {
			document.removeEventListener("pointerdown", onPointerDown);
			document.removeEventListener("keydown", onKeyDown);
		});
	});
}
