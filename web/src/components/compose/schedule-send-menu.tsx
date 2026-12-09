import { DropdownMenu } from "@kobalte/core/dropdown-menu";
import { ChevronDown, X } from "lucide-solid";
import { createSignal, For, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { getUserTimeZone } from "@/lib/time/utils";
import { NewTemplateDialog } from "./new-template-dialog";
import type { ScheduleSendMenuProps } from "./schedule-send-types";
import {
	formatDateTimeLocal,
	formatScheduledSend,
	getScheduleSendOptions,
	parseDateTimeLocal,
} from "./schedule-send-utils";
import { TemplateMenu } from "./template-menu";

const itemClass =
	"flex cursor-pointer items-center rounded-md px-3 py-2 outline-none hover:bg-neutral-100 focus:bg-neutral-100 data-[highlighted]:bg-neutral-100";
const labelClass = "px-3 pb-1 pt-2 text-xs font-medium text-neutral-500";

export function ScheduleSendMenu(props: ScheduleSendMenuProps) {
	const { t } = useLanguage();
	const [newTemplateOpen, setNewTemplateOpen] = createSignal(false);
	const options = getScheduleSendOptions();
	const minimum = () => new Date(Date.now() + 5 * 60 * 1000);

	return (
		<>
			<DropdownMenu placement="bottom-start" gutter={6}>
				<DropdownMenu.Trigger
					type="button"
					disabled={props.disabled}
					aria-label={t("schedule.optionsLabel")}
					class="inline-flex h-8 items-center justify-center rounded-r-lg border-l border-blue-500 bg-blue-600 px-2 text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
				>
					<ChevronDown class="h-4 w-4" />
				</DropdownMenu.Trigger>
				<DropdownMenu.Portal>
					<DropdownMenu.Content class="z-50 min-w-56 rounded-lg border border-neutral-200 bg-white p-1 text-sm shadow-lg">
						<TemplateMenu
							onApply={props.onApplyTemplate}
							onNew={() => setNewTemplateOpen(true)}
						/>
						<DropdownMenu.Separator class="my-1 h-px bg-neutral-100" />
						<div class={labelClass}>{t("schedule.heading")}</div>
						<Show when={props.value}>
							<DropdownMenu.Item
								onSelect={() => props.onChange(null)}
								class={itemClass}
							>
								<X class="mr-2 h-4 w-4" />
								{t("schedule.clear")}
							</DropdownMenu.Item>
							<DropdownMenu.Separator class="my-1 h-px bg-neutral-100" />
						</Show>
						<For each={options}>
							{(option) => (
								<DropdownMenu.Item
									onSelect={() => props.onChange(option.value)}
									class={itemClass}
								>
									{t(option.labelKey)}
									<span class="ml-2 text-xs text-neutral-400">
										{option.value && formatScheduledSend(option.value)}
									</span>
								</DropdownMenu.Item>
							)}
						</For>
						<DropdownMenu.Separator class="my-1 h-px bg-neutral-100" />
						<div class={labelClass}>
							{t("schedule.pick", { timeZone: getUserTimeZone() })}
						</div>
						<input
							type="datetime-local"
							min={formatDateTimeLocal(minimum())}
							value={props.value ? formatDateTimeLocal(props.value) : ""}
							onChange={(event) =>
								props.onChange(parseDateTimeLocal(event.currentTarget.value))
							}
							onKeyDown={(event) => event.stopPropagation()}
							class="mx-2 mb-2 h-9 rounded-md border border-neutral-200 px-2 text-sm outline-none focus:border-blue-400"
						/>
					</DropdownMenu.Content>
				</DropdownMenu.Portal>
			</DropdownMenu>
			<NewTemplateDialog
				open={newTemplateOpen()}
				onOpenChange={setNewTemplateOpen}
				mailboxId={props.mailboxId}
				from={props.from}
			/>
		</>
	);
}
