import { describe, expect, test } from "bun:test";
import { getAttachmentPreviewKind } from "@/components/message-attachment-viewer-utils";
import { isAnimated, mediaKind } from "@/lib/email/media";
import { formatFolderTitle, formatPageTitle } from "@/lib/page-title";

const file = (body: string, type: string) => new File([body], "x", { type });

describe("inline media", () => {
	test("sorts files into pictures, video and the rest", () => {
		expect(mediaKind(file("", "image/gif"))).toBe("image");
		expect(mediaKind(file("", "video/mp4"))).toBe("video");
		expect(mediaKind(file("", "application/pdf"))).toBeNull();
	});

	test("knows which pictures must not be redrawn", async () => {
		expect(await isAnimated(file("GIF89a", "image/gif"))).toBe(true);
		expect(await isAnimated(file("....acTL....", "image/png"))).toBe(true);
		expect(await isAnimated(file("....IDAT....", "image/png"))).toBe(false);
		expect(await isAnimated(file("....ANIM....", "image/webp"))).toBe(true);
		expect(await isAnimated(file("JFIF", "image/jpeg"))).toBe(false);
	});

	test("previews by name when the sender sent plain bytes", () => {
		const bytes = "application/octet-stream";
		expect(getAttachmentPreviewKind({ type: bytes, filename: "a.MP4" })).toBe(
			"video",
		);
		expect(getAttachmentPreviewKind({ type: bytes, filename: "a.svg" })).toBe(
			"unsupported",
		);
		expect(getAttachmentPreviewKind({ type: "image/heic" })).toBe(
			"unsupported",
		);
	});
});

describe("tab title", () => {
	test("reads like Gmail", () => {
		const folder = formatFolderTitle("Inbox", 3638);
		expect(formatPageTitle(null, folder, "a@b.test", "Mail")).toBe(
			"Inbox (3,638) - a@b.test - Mail",
		);
		expect(formatPageTitle("Invoice", folder, "a@b.test", "Mail")).toBe(
			"Invoice - a@b.test - Mail",
		);
		expect(formatPageTitle(null, null, "a@b.test", "Mail")).toBe("Mail");
	});
});
