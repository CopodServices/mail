import clsx from "clsx";
import { Clock } from "lucide-solid";
import { Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { isMessageSnoozed } from "@/components/messages/message-list-row-actions-utils";
import { formatScheduledSendTime } from "@/components/messages/scheduled-send-utils";
import type { MessageStateChipsProps } from "./message-state-chips-types";
import { getSendStateKey } from "./utils";

/**
 * What a row says about the message beyond its sender and subject: a delivery
 * that has not gone out yet, one that failed, or one that is snoozed until a
 * time. A delivered message carries no chip.
 */
export function MessageStateChips(props: MessageStateChipsProps) {
	const { t } = useLanguage();
	const sendKey = () => getSendStateKey(props.message.sendState);
	const snoozed = () => isMessageSnoozed(props.message.snoozedUntil);

	return (
		<Show when={sendKey() || snoozed()}>
			<span class={clsx("flex shrink-0 items-center gap-1", props.class)}>
				<Show when={sendKey()}>
					{(key) => (
						<span
							title={
								props.message.sendState === "failed"
									? (props.message.sendError ?? undefined)
									: undefined
							}
							class={clsx(
								"rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
								props.message.sendState === "failed"
									? "bg-red-100 text-red-700"
									: "bg-neutral-100 text-neutral-600",
							)}
						>
							{t(key())}
						</span>
					)}
				</Show>
				<Show when={snoozed() && props.message.snoozedUntil}>
					<span class="flex items-center gap-1 rounded-full bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600">
						<Clock class="h-3 w-3" />
						{t("list.snoozedUntil", {
							time: formatScheduledSendTime(props.message.snoozedUntil!, t),
						})}
					</span>
				</Show>
			</span>
		</Show>
	);
}

export default MessageStateChips;
