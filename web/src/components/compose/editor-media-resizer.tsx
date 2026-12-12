import { createSignal, For, onCleanup, onMount } from "solid-js";

const MIN_WIDTH = 40;

/** Which way each corner grows the media: 1 is rightwards or downwards. */
const CORNERS = [
	{ x: -1, y: -1, class: "-left-1.5 -top-1.5 cursor-nwse-resize" },
	{ x: 1, y: -1, class: "-right-1.5 -top-1.5 cursor-nesw-resize" },
	{ x: -1, y: 1, class: "-bottom-1.5 -left-1.5 cursor-nesw-resize" },
	{ x: 1, y: 1, class: "-bottom-1.5 -right-1.5 cursor-nwse-resize" },
] as const;

type Drag = {
	x: number;
	y: number;
	width: number;
	ratio: number;
	max: number;
};

/**
 * A frame with a handle on each corner of the selected picture or video.
 * Dragging one sets the `width` attribute, which every mail client honours,
 * and leaves the height to follow so the proportions hold.
 */
export function EditorMediaResizer(props: {
	element: HTMLElement;
	/** The writing area that holds the element. */
	editor: HTMLElement;
	onResize: () => void;
}) {
	const [box, setBox] = createSignal({
		left: 0,
		top: 0,
		width: 0,
		height: 0,
	});
	let frame: HTMLDivElement | undefined;
	let drag: Drag | null = null;

	function measure() {
		// Not offsetParent, which is null while the frame is still hidden.
		const parent = frame?.parentElement;
		if (!parent || !props.element.isConnected) {
			setBox({ left: 0, top: 0, width: 0, height: 0 });
			return;
		}
		const outer = parent.getBoundingClientRect();
		const inner = props.element.getBoundingClientRect();
		setBox({
			left: inner.left - outer.left + parent.scrollLeft,
			top: inner.top - outer.top + parent.scrollTop,
			width: inner.width,
			height: inner.height,
		});
	}

	onMount(() => {
		const element = props.element;
		const editor = props.editor;
		// Covers the media loading or reflowing, and text typed above it.
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		observer.observe(editor);
		editor.addEventListener("input", measure);
		measure();
		onCleanup(() => {
			observer.disconnect();
			editor.removeEventListener("input", measure);
		});
	});

	function start(event: PointerEvent & { currentTarget: HTMLElement }) {
		event.preventDefault();
		event.currentTarget.setPointerCapture(event.pointerId);
		const rect = props.element.getBoundingClientRect();
		const style = getComputedStyle(props.editor);
		drag = {
			x: event.clientX,
			y: event.clientY,
			width: rect.width,
			ratio: rect.height ? rect.width / rect.height : 1,
			max:
				props.editor.clientWidth -
				Number.parseFloat(style.paddingLeft) -
				Number.parseFloat(style.paddingRight),
		};
	}

	function move(event: PointerEvent, corner: (typeof CORNERS)[number]) {
		if (!drag) return;
		const across = (event.clientX - drag.x) * corner.x;
		const down = (event.clientY - drag.y) * corner.y * drag.ratio;
		// Whichever way the pointer travelled further leads.
		const delta = Math.abs(across) > Math.abs(down) ? across : down;
		const width = Math.round(
			Math.min(drag.max, Math.max(MIN_WIDTH, drag.width + delta)),
		);
		props.element.setAttribute("width", String(width));
		props.element.removeAttribute("height");
		if (props.element.style.height) props.element.style.height = "auto";
		measure();
	}

	function end() {
		if (!drag) return;
		drag = null;
		props.onResize();
	}

	return (
		<div
			ref={frame}
			class="pointer-events-none absolute z-10 border border-blue-500"
			classList={{ hidden: box().width === 0 }}
			style={{
				left: `${box().left}px`,
				top: `${box().top}px`,
				width: `${box().width}px`,
				height: `${box().height}px`,
			}}
		>
			<For each={CORNERS}>
				{(corner) => (
					<span
						aria-hidden="true"
						data-resize-handle
						class={`pointer-events-auto absolute h-3 w-3 touch-none rounded-full border-2 border-white bg-blue-600 shadow ${corner.class}`}
						onPointerDown={start}
						onPointerMove={(event) => move(event, corner)}
						onPointerUp={end}
						onPointerCancel={end}
					/>
				)}
			</For>
		</div>
	);
}
