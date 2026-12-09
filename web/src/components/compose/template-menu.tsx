import { DropdownMenu } from "@kobalte/core/dropdown-menu";
import { ChevronRight, FileText, Plus, Trash2 } from "lucide-solid";
import { createSignal, For, onMount, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api/client";
import { textToHtml } from "./rich-text-utils";
import type { ComposeTemplate, TemplateMenuProps } from "./template-types";

const itemClass =
	"flex cursor-pointer items-center rounded-md px-3 py-2 outline-none hover:bg-neutral-100 focus:bg-neutral-100 data-[highlighted]:bg-neutral-100";

/** Must be rendered inside a Kobalte `DropdownMenu.Content`. */
export function TemplateMenu(props: TemplateMenuProps) {
	const { t } = useLanguage();
	const [templates, setTemplates] = createSignal<ComposeTemplate[]>([]);

	onMount(() => {
		void apiFetch("/api/templates", { cache: "no-store" })
			.then(async (response) => {
				if (!response.ok) return;
				const payload = (await response.json()) as {
					data?: Array<{
						id: string;
						title: string;
						text: string;
						html: string;
					}>;
				};
				setTemplates(
					(payload.data ?? []).map((template) => ({
						id: template.id,
						subject: template.title,
						textBody: template.text,
						htmlBody: template.html,
					})),
				);
			})
			.catch(() => {});
	});
	async function remove(id: string) {
		const response = await apiFetch(`/api/templates/${id}`, {
			method: "DELETE",
		});
		if (response.ok)
			setTemplates((current) =>
				current.filter((template) => template.id !== id),
			);
	}

	return (
		<DropdownMenu.Sub gutter={4}>
			<DropdownMenu.SubTrigger
				class={`${itemClass} w-full justify-between data-[expanded]:bg-neutral-100`}
			>
				<span class="flex items-center">
					<FileText class="mr-2 h-4 w-4" />
					{t("template.menu")}
				</span>
				<ChevronRight class="ml-4 h-4 w-4 text-neutral-400" />
			</DropdownMenu.SubTrigger>
			<DropdownMenu.Portal>
				<DropdownMenu.SubContent class="z-50 flex max-h-80 w-64 flex-col rounded-lg border border-neutral-200 bg-white p-1 text-sm shadow-lg">
					<div class="min-h-0 flex-1 overflow-y-auto">
						<Show when={templates().length === 0}>
							<p class="px-3 py-2 text-xs text-neutral-400">
								{t("template.none")}
							</p>
						</Show>
						<For each={templates()}>
							{(template) => (
								<DropdownMenu.Item
									onSelect={() =>
										props.onApply({
											title: template.subject ?? "",
											html:
												template.htmlBody ??
												textToHtml(template.textBody ?? ""),
										})
									}
									class={`${itemClass} group justify-between gap-2`}
								>
									<span class="whitespace-normal break-words">
										{template.subject || t("template.untitled")}
									</span>
									<button
										type="button"
										aria-label={t("template.delete")}
										onPointerDown={(event) => event.stopPropagation()}
										onClick={(event) => {
											event.stopPropagation();
											void remove(template.id);
										}}
										class="shrink-0 rounded p-1 text-neutral-400 opacity-0 hover:text-red-600 group-hover:opacity-100 group-focus:opacity-100"
									>
										<Trash2 class="h-3.5 w-3.5" />
									</button>
								</DropdownMenu.Item>
							)}
						</For>
					</div>
					<DropdownMenu.Separator class="my-1 h-px bg-neutral-100" />
					<DropdownMenu.Item
						onSelect={props.onNew}
						class={`${itemClass} text-blue-600`}
					>
						<Plus class="mr-2 h-4 w-4" />
						{t("template.new")}
					</DropdownMenu.Item>
				</DropdownMenu.SubContent>
			</DropdownMenu.Portal>
		</DropdownMenu.Sub>
	);
}
