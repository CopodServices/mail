import { Archive, Clock, Mail, MailOpen, Trash2 } from "lucide-solid";
import { createSignal, For, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tooltip } from "@/components/ui/tooltip";
import { getUserTimeZone } from "@/lib/time/utils";
import {
	getSnoozePresets,
	isMessageSnoozed,
	snoozeMessage,
	unsnoozeMessage,
} from "./message-list-row-actions-utils";
import type { MessageListRowActionsProps } from "./types";

export function MessageListRowActions(props: MessageListRowActionsProps) {
	const { t } = useLanguage();
	const [snoozeOpen, setSnoozeOpen] = createSignal(false);
	const [snoozedUntil, setSnoozedUntil] = createSignal(
		getSnoozePresets()[0].value,
	);
	const [snoozing, setSnoozing] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);
	const snoozePresets = getSnoozePresets();
	const snoozed = () => isMessageSnoozed(props.message.snoozedUntil);
	const readAction = () => (props.message.read ? "unread" : "read");

	async function handleSnooze() {
		setSnoozing(true);
		setError(null);
		try {
			await snoozeMessage(props.message.id, snoozedUntil());
			setSnoozeOpen(false);
		} catch (nextError) {
			setError(
				nextError instanceof Error ? nextError.message : t("snooze.failed"),
			);
		} finally {
			setSnoozing(false);
		}
	}

	return (
		<>
			<div class="pointer-events-none absolute right-6 top-1/2 z-10 flex -translate-y-1/2 items-center gap-1 pl-3 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 bg-[#f2f6fc] dark:bg-[#f2f6fc]">
				<Tooltip label={t("common.archive")}>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						onClick={() => void props.onAction("archive")}
						aria-label={t("common.archive")}
					>
						<Archive class="h-4 w-4" />
					</Button>
				</Tooltip>
				<Tooltip label={t("common.trash")}>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						onClick={() => void props.onAction("trash")}
						aria-label={t("common.trash")}
					>
						<Trash2 class="h-4 w-4" />
					</Button>
				</Tooltip>
				<Tooltip
					label={
						readAction() === "read"
							? t("common.markRead")
							: t("common.markUnread")
					}
				>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						onClick={() => void props.onAction(readAction())}
						aria-label={
							readAction() === "read"
								? t("common.markRead")
								: t("common.markUnread")
						}
					>
						<Show
							when={readAction() === "read"}
							fallback={<Mail class="h-4 w-4" />}
						>
							<MailOpen class="h-4 w-4" />
						</Show>
					</Button>
				</Tooltip>
				<Tooltip label={snoozed() ? t("common.unsnooze") : t("common.snooze")}>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						onClick={() => {
							if (snoozed()) {
								void unsnoozeMessage(props.message.id);
								return;
							}
							setSnoozeOpen(true);
						}}
						aria-label={snoozed() ? t("common.unsnooze") : t("common.snooze")}
					>
						<Clock class="h-4 w-4" />
					</Button>
				</Tooltip>
			</div>

			<Dialog open={snoozeOpen()} onOpenChange={setSnoozeOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>{t("snooze.title")}</DialogTitle>
						<DialogDescription>{t("snooze.description")}</DialogDescription>
					</DialogHeader>
					<div class="space-y-4">
						<div class="grid gap-2 sm:grid-cols-3">
							<For each={snoozePresets}>
								{(preset) => (
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={() => setSnoozedUntil(preset.value)}
									>
										{t(preset.labelKey)}
									</Button>
								)}
							</For>
						</div>
						<div class="space-y-2">
							<label
								for={`snooze-until-${props.message.id}`}
								class="text-sm font-medium text-neutral-700"
							>
								{t("snooze.selectDateTime", { timeZone: getUserTimeZone() })}
							</label>
							<Input
								id={`snooze-until-${props.message.id}`}
								type="datetime-local"
								value={snoozedUntil()}
								onInput={(event) => setSnoozedUntil(event.currentTarget.value)}
							/>
						</div>
						<Show when={error()}>
							<p class="text-sm text-red-600">{error()}</p>
						</Show>
						<Button
							type="button"
							onClick={() => void handleSnooze()}
							disabled={snoozing()}
						>
							{snoozing() ? t("common.snoozing") : t("common.snooze")}
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
}
