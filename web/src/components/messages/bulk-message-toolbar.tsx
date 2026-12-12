import { DropdownMenu } from "@kobalte/core/dropdown-menu";
import {
	Archive,
	ArchiveRestore,
	ChevronDown,
	Folder,
	FolderInput,
	Inbox,
	Mail,
	MailOpen,
	MoreVertical,
	ShieldAlert,
	ShieldCheck,
	Trash2,
	Undo2,
	X,
} from "lucide-solid";
import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import type { BulkMessageAction } from "@/lib/api/types";
import { supportsPermanentDelete } from "@/lib/messages/permanent-delete-utils";
import type { BulkMessageToolbarProps } from "./types";
import { useMailboxFolders } from "./use-mailbox-folders";

export const menuItemClass =
	"flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-neutral-700 outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-neutral-100";
export const menuLabelClass =
	"mt-1 px-3 pb-1 pt-2 text-sm font-medium text-neutral-500";
export const menuContentClass =
	"menu-enter z-[130] max-h-[min(24rem,var(--kb-menu-content-available-height))] w-54 overflow-y-auto rounded-xl border border-neutral-200 bg-white p-2 shadow-lg";

export function BulkMessageToolbar(props: BulkMessageToolbarProps) {
	const { t } = useLanguage();
	// In archived, spam and trash the usual button would be a no-op, so it becomes the way back to the inbox.
	const archive = () =>
		props.folder === "archived"
			? { action: "inbox", label: t("common.unarchive"), Icon: ArchiveRestore }
			: { action: "archive", label: t("common.archive"), Icon: Archive };
	const spam = () =>
		props.folder === "spam"
			? { action: "inbox", label: t("common.notSpam"), Icon: ShieldCheck }
			: { action: "spam", label: t("common.reportSpam"), Icon: ShieldAlert };
	const trash = () =>
		props.folder === "trash"
			? { action: "inbox", label: t("common.restore"), Icon: Undo2 }
			: { action: "trash", label: t("common.delete"), Icon: Trash2 };
	// Trash and Spam also offer the irreversible delete; the page confirms before running it.
	const canDeleteForever = () => supportsPermanentDelete(props.folder);
	const moveOptions = () =>
		[
			{
				value: "inbox",
				label: t("navigation.inbox"),
				Icon: Inbox,
				hidden: !props.folder || props.folder === "inbox",
			},
			{
				value: "archive",
				label: t("navigation.archived"),
				Icon: Archive,
				hidden: props.folder === "archived",
			},
			{
				value: "spam",
				label: t("navigation.spam"),
				Icon: ShieldAlert,
				hidden: props.folder === "spam",
			},
			{
				value: "trash",
				label: t("navigation.trash"),
				Icon: Trash2,
				hidden: props.folder === "trash",
			},
		].filter((option) => !option.hidden);
	const mailbox = useSelectedMailbox();
	const folders = useMailboxFolders(() => mailbox.selectedMailbox?.id);
	return (
		<div class="flex min-w-0 items-center gap-2 text-neutral-600 w-full">
			<Show when={!props.hideSelectedCount}>
				<span class="mr-2 text-sm font-medium text-neutral-800">
					{t("common.selectedCount", { count: props.selectedCount })}
				</span>
			</Show>
			<span class="flex-1 md:hidden" />
			<Tooltip label={archive().label} class="max-md:hidden">
				<Button
					variant="ghost"
					size="sm"
					onClick={() => props.onAction(archive().action as BulkMessageAction)}
					disabled={props.pending}
					aria-label={archive().label}
				>
					<Dynamic component={archive().Icon} class="h-4 w-4" />
				</Button>
			</Tooltip>
			<Tooltip label={spam().label} class="max-md:hidden">
				<Button
					variant="ghost"
					size="sm"
					onClick={() => props.onAction(spam().action as BulkMessageAction)}
					disabled={props.pending}
					aria-label={spam().label}
				>
					<Dynamic component={spam().Icon} class="h-4 w-4" />
				</Button>
			</Tooltip>
			<Tooltip label={trash().label}>
				<Button
					variant="ghost"
					size="sm"
					onClick={() => props.onAction(trash().action as BulkMessageAction)}
					disabled={props.pending}
					aria-label={trash().label}
				>
					<Dynamic component={trash().Icon} class="h-4 w-4" />
				</Button>
			</Tooltip>
			<Show when={canDeleteForever()}>
				<Tooltip label={t("common.deleteForever")}>
					<Button
						variant="ghost"
						size="sm"
						class="text-red-600 hover:text-red-700"
						onClick={() => props.onAction("delete")}
						disabled={props.pending}
						aria-label={t("common.deleteForever")}
					>
						<Trash2 class="h-4 w-4" />
					</Button>
				</Tooltip>
			</Show>
			<Tooltip
				label={
					props.hasUnreadSelection
						? t("common.markRead")
						: t("common.markUnread")
				}
			>
				<Button
					variant="ghost"
					size="sm"
					onClick={() =>
						props.onAction(props.hasUnreadSelection ? "read" : "unread")
					}
					disabled={props.pending}
					aria-label={
						props.hasUnreadSelection
							? t("common.markRead")
							: t("common.markUnread")
					}
				>
					<Show
						when={props.hasUnreadSelection}
						fallback={<Mail class="h-4 w-4" />}
					>
						<MailOpen class="h-4 w-4" />
					</Show>
				</Button>
			</Tooltip>
			<span class="flex-1 max-md:hidden" />
			<DropdownMenu placement="bottom-end" gutter={4}>
				<Tooltip label={t("common.moveSelected")} class="max-md:hidden">
					<DropdownMenu.Trigger
						as={Button}
						variant="ghost"
						size="sm"
						class="max-md:hidden gap-1.5 bg-white text-xs font-medium text-neutral-700"
						disabled={props.pending}
						aria-label={t("common.moveSelected")}
					>
						<FolderInput class="h-4 w-4" />
						{t("common.moveTo")}
						<ChevronDown class="h-3.5 w-3.5 text-neutral-500" />
					</DropdownMenu.Trigger>
				</Tooltip>
				<DropdownMenu.Portal>
					<DropdownMenu.Content class={menuContentClass}>
						<For each={moveOptions()}>
							{(option) => (
								<DropdownMenu.Item
									class={menuItemClass}
									onSelect={() =>
										props.onAction(option.value as BulkMessageAction)
									}
								>
									<Dynamic component={option.Icon} class="h-4 w-4" />
									{option.label}
								</DropdownMenu.Item>
							)}
						</For>
						<Show when={folders().length > 0}>
							<DropdownMenu.Separator class="my-1 h-px bg-neutral-100" />
							<div class={menuLabelClass}>{t("navigation.folders")}</div>
							<For each={folders()}>
								{(item) => (
									<DropdownMenu.Item
										class={menuItemClass}
										onSelect={() => props.onAction("folder", item.id)}
									>
										<Folder
											class="h-4 w-4 shrink-0"
											style={{ color: item.color }}
										/>
										<span class="truncate">{item.name}</span>
									</DropdownMenu.Item>
								)}
							</For>
						</Show>
					</DropdownMenu.Content>
				</DropdownMenu.Portal>
			</DropdownMenu>
			<Tooltip label={t("common.clearSelection")} class="max-md:hidden">
				<Button
					variant="ghost"
					size="sm"
					onClick={props.onClearSelection}
					disabled={props.pending}
					aria-label={t("common.clearSelection")}
				>
					<X class="h-4 w-4" />
				</Button>
			</Tooltip>
			<DropdownMenu placement="bottom-end" gutter={4}>
				<DropdownMenu.Trigger
					as={Button}
					variant="ghost"
					size="sm"
					class="md:hidden"
					disabled={props.pending}
					aria-label={t("common.moreActions")}
				>
					<MoreVertical class="h-4 w-4" />
				</DropdownMenu.Trigger>
				<DropdownMenu.Portal>
					<DropdownMenu.Content class="z-[130] min-w-44 rounded-xl border border-neutral-200 bg-white p-1 shadow-xl md:hidden">
						<DropdownMenu.Item
							class={menuItemClass}
							onSelect={() =>
								props.onAction(archive().action as BulkMessageAction)
							}
						>
							<Dynamic component={archive().Icon} class="h-4 w-4" />
							{archive().label}
						</DropdownMenu.Item>
						<DropdownMenu.Item
							class={menuItemClass}
							onSelect={() =>
								props.onAction(spam().action as BulkMessageAction)
							}
						>
							<Dynamic component={spam().Icon} class="h-4 w-4" />
							{spam().label}
						</DropdownMenu.Item>
						<Show when={canDeleteForever()}>
							<DropdownMenu.Item
								class={`${menuItemClass} text-red-600`}
								onSelect={() => props.onAction("delete")}
							>
								<Trash2 class="h-4 w-4" />
								{t("common.deleteForever")}
							</DropdownMenu.Item>
						</Show>
						<DropdownMenu.Separator class="my-1 h-px bg-neutral-100" />
						<DropdownMenu.Item
							class={menuItemClass}
							onSelect={props.onClearSelection}
						>
							<X class="h-4 w-4" />
							{t("common.clearSelection")}
						</DropdownMenu.Item>
					</DropdownMenu.Content>
				</DropdownMenu.Portal>
			</DropdownMenu>
		</div>
	);
}
