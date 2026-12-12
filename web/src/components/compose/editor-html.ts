/**
 * The two shapes of a composed body: the stored HTML, which names its media by
 * cid:, and the editor's DOM, which needs a URL it can draw.
 */
import { sanitizeEditorHtml, sanitizeEmailHtml } from "@/lib/email/html";

const CID_ATTRIBUTE = "data-copod-cid";

/**
 * Runs a transform with long data: URLs swapped for short names, so typing
 * under a large embedded GIF does not reparse megabytes on every keystroke.
 */
function withoutDataUrls(
	html: string,
	transform: (html: string) => string,
): string {
	const held: string[] = [];
	const shortened = html.replace(
		/\bsrc="(data:(?:image|video|audio)\/[^"]{256,})"/g,
		(_, url: string) => `src="cid:held-${held.push(url) - 1}@data"`,
	);
	return transform(shortened).replace(
		/cid:held-(\d+)@data/g,
		(match, index: string) => held[Number(index)] ?? match,
	);
}

function drawableUrl(url: string, cid: string): string {
	// Positions shift as parts are removed; the name keeps each URL distinct.
	return `${url}&cid=${encodeURIComponent(cid)}`;
}

/** Point every cid: element at the URL that currently serves that part. */
export function showMedia(root: ParentNode, urls: Map<string, string>) {
	for (const element of root.querySelectorAll(
		`[src^="cid:"], [${CID_ATTRIBUTE}]`,
	)) {
		const cid =
			element.getAttribute(CID_ATTRIBUTE) ??
			element.getAttribute("src")!.slice(4);
		const url = urls.get(cid);
		if (!url) continue;
		element.setAttribute(CID_ATTRIBUTE, cid);
		const src = drawableUrl(url, cid);
		if (element.getAttribute("src") !== src) element.setAttribute("src", src);
	}
}

export function fillEditor(
	editor: HTMLElement,
	value: string,
	urls: Map<string, string>,
) {
	// A template is inert: nothing tries to load a cid: address before it is mapped.
	const template = document.createElement("template");
	template.innerHTML = withoutDataUrls(value, sanitizeEditorHtml);
	showMedia(template.content, urls);
	editor.replaceChildren(template.content);
}

/** The editor's content as it is stored and sent. */
export function readEditor(editor: HTMLElement): string {
	// Copied into a detached document, so restoring cid: does not fetch it.
	const copy = document.implementation
		.createHTMLDocument()
		.importNode(editor, true);
	for (const element of copy.querySelectorAll(`[${CID_ATTRIBUTE}]`)) {
		element.setAttribute("src", `cid:${element.getAttribute(CID_ATTRIBUTE)}`);
		element.removeAttribute(CID_ATTRIBUTE);
	}
	return withoutDataUrls(
		copy.innerHTML,
		(html) => sanitizeEmailHtml(html, { forOutgoing: true }) ?? "",
	);
}
