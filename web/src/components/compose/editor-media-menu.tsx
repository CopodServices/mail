import { For } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import type { TranslationKey } from "@/lib/i18n/types";

const SIZES: Array<{ labelKey: TranslationKey; width: string | null }> = [
	{ labelKey: "editor.imageSmall", width: "240" },
	{ labelKey: "editor.imageFit", width: "100%" },
	{ labelKey: "editor.imageOriginal", width: null },
];

/** The controls for the picture or video the writer clicked. */
export function EditorMediaMenu(props: {
	element: HTMLElement;
	onChange: () => void;
	onClose: () => void;
}) {
	const { t } = useLanguage();
	const button = "rounded-md px-2 py-1 text-xs hover:bg-neutral-100";
	function resize(width: string | null) {
		if (width) props.element.setAttribute("width", width);
		else props.element.removeAttribute("width");
		props.onChange();
		props.onClose();
	}
	return (
		<div
			class="mx-4 mb-1 flex w-fit shrink-0 items-center gap-1 rounded-lg border border-neutral-200 bg-white p-1 text-neutral-700 shadow-sm"
			onMouseDown={(event) => event.preventDefault()}
		>
			<For each={SIZES}>
				{(size) => (
					<button
						type="button"
						class={button}
						onClick={() => resize(size.width)}
					>
						{t(size.labelKey)}
					</button>
				)}
			</For>
			<button
				type="button"
				class={`${button} text-red-600`}
				onClick={() => {
					props.element.remove();
					props.onChange();
					props.onClose();
				}}
			>
				{t("editor.removeMedia")}
			</button>
		</div>
	);
}
