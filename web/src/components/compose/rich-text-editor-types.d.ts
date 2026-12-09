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
};

export type ToolbarCommand = {
	command: string;
	labelKey: TranslationKey;
	icon: (props: { class?: string }) => JSX.Element;
	value?: string;
};
