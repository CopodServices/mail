/**
 * Preparing pictures and video that go inside a message body.
 *
 * Attached files are never touched: this is only for media the writer inserts
 * or pastes into the text.
 */

/** Longest edge of a still picture in a body. */
const MAX_EDGE = 1600;
/** A small JPEG or PNG is embedded exactly as it is. */
const KEEP_BYTES = 1_000_000;

export type MediaKind = "image" | "video";

export function mediaKind(file: File): MediaKind | null {
	if (/^video\/(mp4|webm|ogg|quicktime)$/.test(file.type)) return "video";
	if (file.type.startsWith("image/")) return "image";
	return null;
}

/** Whether a file holds more than one frame, which redrawing would flatten. */
export async function isAnimated(file: Blob): Promise<boolean> {
	if (file.type === "image/gif" || file.type === "image/apng") return true;
	if (file.type !== "image/png" && file.type !== "image/webp") return false;
	// Both formats announce animation in a chunk ahead of the first frame.
	const head = new TextDecoder("latin1").decode(
		await file.slice(0, 4096).arrayBuffer(),
	);
	return head.includes(file.type === "image/png" ? "acTL" : "ANIM");
}

function decode(file: Blob): Promise<HTMLImageElement | null> {
	return new Promise((resolve) => {
		const url = URL.createObjectURL(file);
		const image = new Image();
		image.onload = () => {
			URL.revokeObjectURL(url);
			resolve(image);
		};
		image.onerror = () => {
			URL.revokeObjectURL(url);
			resolve(null);
		};
		image.src = url;
	});
}

/**
 * The picture as it should travel in a body: animated ones untouched, large
 * still ones scaled down, and formats other mail apps cannot draw (WebP, AVIF,
 * BMP, SVG) redrawn as PNG or JPEG. Null when this browser cannot read it.
 */
export async function prepareInlineImage(file: File): Promise<File | null> {
	if (await isAnimated(file)) return file;
	const image = await decode(file);
	if (!image) return null;
	const width = image.naturalWidth || MAX_EDGE;
	const height = image.naturalHeight || MAX_EDGE;
	const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
	const universal = file.type === "image/jpeg" || file.type === "image/png";
	if (universal && scale === 1 && file.size <= KEEP_BYTES) return file;

	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(width * scale));
	canvas.height = Math.max(1, Math.round(height * scale));
	canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
	const type = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
	const blob = await new Promise<Blob | null>((resolve) =>
		canvas.toBlob(resolve, type, 0.85),
	);
	if (!blob) return null;
	const extension = type === "image/jpeg" ? "jpg" : "png";
	const name = file.name.replace(/\.[^.]*$/, "") || "image";
	return new File([blob], `${name}.${extension}`, { type });
}

export function readAsDataUrl(file: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(file);
	});
}
