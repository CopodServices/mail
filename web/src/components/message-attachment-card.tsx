import { ArrowDownToLine, Play } from "lucide-solid";
import { Match, Switch } from "solid-js";
import { Dynamic } from "solid-js/web";
import { useLanguage } from "@/components/language-provider";
import { formatAttachmentSize } from "@/components/messages/message-detail/utils";
import type { MessageAttachmentCardProps } from "./message-attachment-card-types";
import { getAttachmentVisual } from "./message-attachment-card-utils";
import { getAttachmentFileUrl } from "./message-attachment-viewer-utils";

export function MessageAttachmentCard(props: MessageAttachmentCardProps) {
	const { t } = useLanguage();
	const visual = () => getAttachmentVisual(props.attachment);
	const previewUrl = () =>
		getAttachmentFileUrl(props.messageId, props.attachment.id, "preview");

	return (
		<button
			type="button"
			onClick={() => props.onPreview(props.attachment)}
			class="group flex w-full items-center gap-3 rounded-lg border border-neutral-200 p-2.5 text-left transition-colors hover:border-blue-200 hover:bg-blue-50/40"
		>
			<Switch>
				<Match when={visual().thumbnail === "image"}>
					<img
						src={previewUrl()}
						alt=""
						loading="lazy"
						class="h-14 w-14 shrink-0 rounded-md bg-neutral-100 object-cover"
					/>
				</Match>
				<Match when={visual().thumbnail === "video"}>
					<span class="relative h-14 w-14 shrink-0 overflow-hidden rounded-md bg-neutral-900">
						<video
							src={previewUrl()}
							muted
							preload="metadata"
							playsinline
							class="h-full w-full object-cover"
						/>
						<span class="absolute inset-0 flex items-center justify-center bg-neutral-950/20">
							<Play class="h-5 w-5 fill-white text-white" />
						</span>
					</span>
				</Match>
				<Match when={visual().thumbnail === null}>
					<span
						class={`flex h-14 w-14 shrink-0 items-center justify-center rounded-md ${visual().iconClassName}`}
					>
						<Dynamic component={visual().icon} class="h-6 w-6" />
					</span>
				</Match>
			</Switch>
			<span class="min-w-0 flex-1 text-left">
				<span class="block truncate text-sm font-medium text-neutral-900">
					{props.attachment.filename}
				</span>
				<span class="mt-0.5 block truncate text-xs text-neutral-500">
					{t(visual().labelKey)} · {formatAttachmentSize(props.attachment.size)}
				</span>
			</span>
			<ArrowDownToLine class="h-4 w-4 shrink-0 text-neutral-400 transition-colors group-hover:text-blue-600" />
		</button>
	);
}
