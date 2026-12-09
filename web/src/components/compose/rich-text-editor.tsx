import {
	Bold,
	Italic,
	Link2,
	List,
	ListOrdered,
	Quote,
	RemoveFormatting,
	Strikethrough,
	Underline,
} from "lucide-solid";
import {
	createEffect,
	createSignal,
	For,
	onCleanup,
	onMount,
	Show,
} from "solid-js";
import { Dynamic } from "solid-js/web";
import { useLanguage } from "@/components/language-provider";
import { EmailHtmlRenderer } from "@/components/messages/email-html-renderer";
import { Tooltip } from "@/components/ui/tooltip";
import { sanitizeEditorHtml, sanitizeEmailHtml } from "@/lib/email/html";
import { cn } from "@/lib/utils";
import type {
	RichTextEditorProps,
	ToolbarCommand,
} from "./rich-text-editor-types";

const COMMANDS: ToolbarCommand[] = [
	{ command: "bold", labelKey: "editor.bold", icon: Bold },
	{ command: "italic", labelKey: "editor.italic", icon: Italic },
	{ command: "underline", labelKey: "editor.underline", icon: Underline },
	{
		command: "strikeThrough",
		labelKey: "editor.strikethrough",
		icon: Strikethrough,
	},
	{
		command: "insertUnorderedList",
		labelKey: "editor.bulletedList",
		icon: List,
	},
	{
		command: "insertOrderedList",
		labelKey: "editor.numberedList",
		icon: ListOrdered,
	},
	{
		command: "formatBlock",
		labelKey: "editor.quote",
		icon: Quote,
		value: "blockquote",
	},
];

const toolbarButton =
	"rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900";

/**
 * A small HTML editor built on contentEditable. It stays deliberately light:
 * inline styles, lists, quotes and links, with pasted content flattened to
 * text so a message never carries another site's markup.
 */
export function RichTextEditor(props: RichTextEditorProps) {
	const { t } = useLanguage();
	let editor: HTMLDivElement | undefined;
	const [active, setActive] = createSignal<Record<string, boolean>>({});
	const [linkOpen, setLinkOpen] = createSignal(false);
	const [linkUrl, setLinkUrl] = createSignal("");
	const [showQuoted, setShowQuoted] = createSignal(false);
	let savedRange: Range | null = null;

	// Keep the DOM in step with the value without resetting the caret on every keystroke.
	createEffect(() => {
		const value = props.value;
		if (!editor) return;
		const safeValue = sanitizeEditorHtml(value);
		if (editor.innerHTML !== safeValue) editor.innerHTML = safeValue;
	});

	onMount(() => {
		function refresh() {
			if (!editor || !editor.contains(document.activeElement)) return;
			const next: Record<string, boolean> = {};
			for (const item of COMMANDS) {
				if (item.command === "formatBlock") {
					next[item.command] =
						document.queryCommandValue("formatBlock").toLowerCase() ===
						"blockquote";
				} else {
					next[item.command] = document.queryCommandState(item.command);
				}
			}
			setActive(next);
		}
		document.addEventListener("selectionchange", refresh);
		onCleanup(() => document.removeEventListener("selectionchange", refresh));
	});

	function emit() {
		// Export validated original resource addresses, never the blocked preview placeholders.
		props.onChange(
			sanitizeEmailHtml(editor?.innerHTML ?? "", {
				forOutgoing: true,
			}) ?? "",
		);
	}

	function run(command: string, commandValue?: string) {
		editor?.focus();
		if (command === "formatBlock" && active().formatBlock) {
			document.execCommand("formatBlock", false, "div");
		} else {
			document.execCommand(command, false, commandValue);
		}
		emit();
	}

	function openLink() {
		const selection = window.getSelection();
		savedRange =
			selection && selection.rangeCount > 0
				? selection.getRangeAt(0).cloneRange()
				: null;
		setLinkUrl("");
		setLinkOpen(true);
	}

	function applyLink() {
		const url = linkUrl().trim();
		setLinkOpen(false);
		if (!url) return;
		const href = /^(https?:|mailto:)/i.test(url) ? url : `https://${url}`;
		editor?.focus();
		const selection = window.getSelection();
		if (savedRange && selection) {
			selection.removeAllRanges();
			selection.addRange(savedRange);
		}
		if (selection && selection.isCollapsed) {
			document.execCommand(
				"insertHTML",
				false,
				`<a href="${href.replace(/"/g, "&quot;")}">${href}</a>`,
			);
		} else {
			document.execCommand("createLink", false, href);
		}
		emit();
	}

	function onPaste(event: ClipboardEvent) {
		event.preventDefault();
		const text = event.clipboardData?.getData("text/plain") ?? "";
		document.execCommand("insertText", false, text);
	}

	function onKeyDown(event: KeyboardEvent) {
		if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
			event.preventDefault();
			openLink();
		}
	}

	return (
		<div class={cn("flex min-h-0 flex-1 flex-col", props.class)}>
			<div class="relative min-h-0 flex-1 overflow-y-auto">
				{/* The editor owns its DOM: Solid renders it empty and the effect above fills it. */}
				<div
					ref={(el) => {
						editor = el;
						el.innerHTML = sanitizeEditorHtml(props.value);
					}}
					id={props.id}
					role="textbox"
					aria-multiline="true"
					aria-label={t("editor.messageBody")}
					contentEditable={!props.disabled}
					data-placeholder={props.placeholder}
					onInput={emit}
					onBlur={emit}
					onPaste={onPaste}
					onKeyDown={onKeyDown}
					class={cn(
						"email-body max-w-none px-4 py-3 text-sm text-neutral-900 outline-none",
						"min-h-32 empty:before:pointer-events-none empty:before:text-neutral-400 empty:before:content-[attr(data-placeholder)]",
						props.disabled && "cursor-not-allowed opacity-60",
					)}
				/>
				<Show when={props.quotedHtml}>
					{(quoted) => (
						<div class="px-4 pb-3">
							<button
								type="button"
								onClick={() => setShowQuoted((open) => !open)}
								aria-expanded={showQuoted()}
								class="rounded-full border border-neutral-200 bg-neutral-100 px-2 text-xs leading-5 text-neutral-500 hover:bg-neutral-200"
								title={
									showQuoted() ? t("editor.hideQuoted") : t("editor.showQuoted")
								}
							>
								•••
							</button>
							<Show when={showQuoted()}>
								<EmailHtmlRenderer
									class="mt-2"
									html={quoted()}
									preserveLeadingQuote
								/>
							</Show>
						</div>
					)}
				</Show>
			</div>
			{props.footerContent}
			<div class="relative flex items-center gap-0.5 border-t border-neutral-100 px-4 py-3">
				{props.toolbarStart}
				<For each={COMMANDS}>
					{(item) => (
						<Tooltip label={t(item.labelKey)}>
							<button
								type="button"
								aria-label={t(item.labelKey)}
								aria-pressed={!!active()[item.command]}
								disabled={props.disabled}
								onMouseDown={(event) => event.preventDefault()}
								onClick={() => run(item.command, item.value)}
								class={cn(
									toolbarButton,
									active()[item.command] && "bg-neutral-200 text-neutral-900",
								)}
							>
								<Dynamic component={item.icon} class="h-4 w-4" />
							</button>
						</Tooltip>
					)}
				</For>
				<Tooltip label={t("editor.insertLinkHint")}>
					<button
						type="button"
						aria-label={t("editor.insertLink")}
						disabled={props.disabled}
						onMouseDown={(event) => event.preventDefault()}
						onClick={openLink}
						class={toolbarButton}
					>
						<Link2 class="h-4 w-4" />
					</button>
				</Tooltip>
				<Tooltip label={t("editor.clearFormatting")}>
					<button
						type="button"
						aria-label={t("editor.clearFormatting")}
						disabled={props.disabled}
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => run("removeFormat")}
						class={toolbarButton}
					>
						<RemoveFormatting class="h-4 w-4" />
					</button>
				</Tooltip>
				{props.toolbarEnd}
				<Show when={linkOpen()}>
					<form
						class="absolute bottom-full left-2 z-10 mb-1 flex items-center gap-2 rounded-lg border border-neutral-200 bg-white p-2 shadow-lg"
						onSubmit={(event) => {
							event.preventDefault();
							applyLink();
						}}
					>
						<input
							ref={(el) => queueMicrotask(() => el.focus())}
							value={linkUrl()}
							onInput={(event) => setLinkUrl(event.currentTarget.value)}
							onKeyDown={(event) => {
								if (event.key === "Escape") setLinkOpen(false);
							}}
							placeholder="https://example.com"
							class="h-8 w-64 rounded-md border border-neutral-200 px-2 text-sm outline-none focus:border-blue-400"
						/>
						<button
							type="submit"
							class="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
						>
							{t("editor.apply")}
						</button>
					</form>
				</Show>
			</div>
		</div>
	);
}
