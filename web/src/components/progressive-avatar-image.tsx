import { createEffect, createSignal, on, onCleanup, Show } from "solid-js";
import type { ProgressiveAvatarImageProps } from "./progressive-avatar-image-types";
import { getAvatarPreviewUrl } from "./progressive-avatar-image-utils";

export function ProgressiveAvatarImage(props: ProgressiveAvatarImageProps) {
	const [previewReadyFor, setPreviewReadyFor] = createSignal<string | null>(
		null,
	);
	const [previewFailedFor, setPreviewFailedFor] = createSignal<string | null>(
		null,
	);
	const [fullReadyFor, setFullReadyFor] = createSignal<string | null>(null);
	const [failedFor, setFailedFor] = createSignal<string | null>(null);
	let imageRef: HTMLImageElement | undefined;
	const showFull = () =>
		previewFailedFor() === props.src || fullReadyFor() === props.src;

	createEffect(
		on(
			() => props.src,
			(src) => {
				const image = imageRef;
				if (!image?.complete) return;
				if (image.naturalWidth > 0) setPreviewReadyFor(src);
				else setPreviewFailedFor(src);
			},
		),
	);

	createEffect(() => {
		const src = props.src;
		if (previewReadyFor() !== src) return;
		let cancelled = false;
		const image = new Image();
		image.onload = () => {
			if (!cancelled) setFullReadyFor(src);
		};
		image.onerror = () => {
			if (!cancelled) {
				setFailedFor(src);
				props.onError?.();
			}
		};
		image.src = src;
		onCleanup(() => {
			cancelled = true;
			image.onload = null;
			image.onerror = null;
		});
	});

	return (
		<Show when={failedFor() !== props.src}>
			<img
				ref={imageRef}
				src={showFull() ? props.src : getAvatarPreviewUrl(props.src)}
				alt={props.alt}
				class={props.class}
				style={showFull() ? undefined : { filter: "blur(4px)" }}
				onLoad={() => {
					if (!showFull()) setPreviewReadyFor(props.src);
				}}
				onError={() => {
					if (showFull()) {
						setFailedFor(props.src);
						props.onError?.();
					} else {
						setPreviewFailedFor(props.src);
					}
				}}
			/>
		</Show>
	);
}
