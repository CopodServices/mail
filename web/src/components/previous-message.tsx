import { ChevronRight } from "lucide-solid";
import { For, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import type { PreviousMessageProps } from "./previous-message-types";

export function PreviousMessage(props: PreviousMessageProps) {
	const { t } = useLanguage();
	return (
		<details class="group mt-4 border-l-2 border-neutral-200 pl-4">
			<summary class="flex cursor-pointer list-none items-center gap-2 rounded-md py-2 text-xs font-medium text-neutral-500 hover:text-neutral-800">
				<ChevronRight class="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-90" />
				<span>
					{t(
						props.message.direction === "sent"
							? "message.previous.sent"
							: "message.previous.received",
						{ date: props.message.dateLine },
					)}
				</span>
			</summary>
			<div class="pb-2 pl-5 text-neutral-600">
				<Show when={props.message.content}>
					<pre class="whitespace-pre-wrap text-sm font-sans">
						{props.message.content}
					</pre>
				</Show>
				<For each={props.message.quotedContent}>
					{(nestedMessage) => <PreviousMessage message={nestedMessage} />}
				</For>
			</div>
		</details>
	);
}
