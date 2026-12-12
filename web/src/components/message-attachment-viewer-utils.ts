import type { MessageAttachment } from "@/components/messages/message-detail/types";
import type { AttachmentPreviewKind } from "./message-attachment-viewer-types";

export function getAttachmentFileUrl(
	messageId: string,
	attachmentId: string,
	mode: "download" | "preview" = "download",
): string {
	const suffix = mode === "preview" ? "?preview=1" : "?download=1";
	return `/api/messages/${messageId}/attachments/${attachmentId}${suffix}`;
}

// Types a browser can show, for a file its sender labelled as plain bytes.
const TYPES_BY_EXTENSION: Record<string, string> = {
	aac: "audio/aac",
	apng: "image/apng",
	avif: "image/avif",
	bmp: "image/bmp",
	flac: "audio/flac",
	gif: "image/gif",
	jpeg: "image/jpeg",
	jpg: "image/jpeg",
	m4a: "audio/mp4",
	m4v: "video/mp4",
	mov: "video/quicktime",
	mp3: "audio/mpeg",
	mp4: "video/mp4",
	ogg: "audio/ogg",
	ogv: "video/ogg",
	pdf: "application/pdf",
	png: "image/png",
	wav: "audio/wav",
	webm: "video/webm",
	webp: "image/webp",
};

// Pictures no browser but Safari can decode, and SVG, which can carry script.
const NOT_DRAWABLE = /^image\/(?:svg\+xml|hei[cf]|tiff)/;

export function getAttachmentPreviewKind(
	attachment: Pick<MessageAttachment, "type"> & { filename?: string },
): AttachmentPreviewKind {
	let type = attachment.type.toLowerCase();
	if (type === "application/octet-stream") {
		const extension = attachment.filename?.split(".").pop()?.toLowerCase();
		type = TYPES_BY_EXTENSION[extension ?? ""] ?? type;
	}
	if (type === "application/pdf") return "pdf";
	if (type.startsWith("audio/")) return "audio";
	if (type.startsWith("video/")) return "video";
	if (type.startsWith("image/") && !NOT_DRAWABLE.test(type)) return "image";
	if (
		type.startsWith("text/plain") ||
		type === "application/json" ||
		type === "application/xml" ||
		type === "text/csv"
	) {
		return "text";
	}
	return "unsupported";
}
