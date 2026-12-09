import { createSignal, For, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import {
	getSnoozePresets,
	snoozeMessage,
} from "@/components/messages/message-list-row-actions-utils";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { getUserTimeZone } from "@/lib/time/utils";
import type { MessageSnoozeDialogProps } from "./types";

export function MessageSnoozeDialog(props: MessageSnoozeDialogProps) {
	const { t } = useLanguage();
	const [snoozedUntil, setSnoozedUntil] = createSignal(
		getSnoozePresets()[0].value,
	);
	const [snoozing, setSnoozing] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);
	const snoozePresets = getSnoozePresets();

	async function handleSnooze() {
		setSnoozing(true);
		setError(null);
		try {
			await snoozeMessage(props.messageId, snoozedUntil());
			props.onOpenChange(false);
		} catch (nextError) {
			setError(
				nextError instanceof Error ? nextError.message : t("snooze.failed"),
			);
		} finally {
			setSnoozing(false);
		}
	}

	return (
		<Dialog open={props.open} onOpenChange={props.onOpenChange}>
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
							for={`header-snooze-until-${props.messageId}`}
							class="text-sm font-medium text-neutral-700"
						>
							{t("snooze.selectDateTime", { timeZone: getUserTimeZone() })}
						</label>
						<Input
							id={`header-snooze-until-${props.messageId}`}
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
	);
}
