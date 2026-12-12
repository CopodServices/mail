import type { JSX } from "solid-js";
import type { TranslationKey } from "@/lib/i18n/types";
export type RichTextEditorProps = {
	id: string;
	/** Editable HTML. */
	value: string;
	onChange: (html: string) => void;
	/** Quoted or forwarded HTML shown folded under the editable area. */
	quotedHtml?: string | null;
	disabled?: boolean;
	placeholder?: string;
	class?: string;
	toolbarStart?: JSX.Element;
	toolbarEnd?: JSX.Element;
	footerContent?: JSX.Element;
	/** Extra classes for the writing area, such as a taller minimum. */
	areaClass?: string;
	/** Offers pictures (and video) inside the body. */
	media?: EditorMedia;
};

export type EditorMedia = {
	/** What the file picker offers. */
	accept: string;
	/** Stores the files and says how to draw each one that can be embedded. */
	add: (files: File[]) => Promise<InsertedMedia[]>;
	/** cid: name to the URL that serves it. */
	urls?: Map<string, string>;
};

export type InsertedMedia = {
	kind: "image" | "video";
	src: string;
	cid?: string;
	name: string;
};

export type ToolbarCommand = {
	command: string;
	labelKey: TranslationKey;
	icon: (props: { class?: string }) => JSX.Element;
	value?: string;
};
