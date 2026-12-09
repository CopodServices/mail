import { ArrowDownToLine, FileWarning } from "lucide-solid";
import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { buttonVariants } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api/client";
import type { MessageAttachmentViewerProps } from "./message-attachment-viewer-types";
import {
	getAttachmentFileUrl,
	getAttachmentPreviewKind,
} from "./message-attachment-viewer-utils";

export function MessageAttachmentViewer(props: MessageAttachmentViewerProps) {
	const { t } = useLanguage();
	const [textContent, setTextContent] = createSignal("");
	const [textError, setTextError] = createSignal("");

	const previewKind = () =>
		props.attachment
			? getAttachmentPreviewKind(props.attachment)
			: "unsupported";
	const previewUrl = () =>
		props.attachment
			? getAttachmentFileUrl(props.messageId, props.attachment.id, "preview")
			: "";
	const downloadUrl = () =>
		props.attachment
			? getAttachmentFileUrl(props.messageId, props.attachment.id, "download")
			: "";

	createEffect(() => {
		if (!props.open || !props.attachment || previewKind() !== "text") return;
		const url = previewUrl();
		let cancelled = false;
		onCleanup(() => {
			cancelled = true;
		});
		setTextContent("");
		setTextError("");

		apiFetch(url)
			.then(async (response) => {
				if (!response.ok) throw new Error(t("attachment.loadFailed"));
				const content = await response.text();
				if (!cancelled) setTextContent(content);
			})
			.catch((error) => {
				if (!cancelled) {
					setTextError(
						error instanceof Error ? error.message : t("attachment.loadFailed"),
					);
				}
			});
	});

	return (
		<Show when={props.attachment}>
			{(attachment) => (
				<Dialog open={props.open} onOpenChange={props.onOpenChange}>
					<DialogContent class="flex h-[min(88vh,900px)] w-[min(1100px,calc(100vw-32px))] flex-col gap-4 overflow-hidden">
						<DialogHeader class="shrink-0 pr-10">
							<DialogTitle class="truncate">
								{attachment().filename}
							</DialogTitle>
							<DialogDescription>{attachment().type}</DialogDescription>
						</DialogHeader>

						<div class="flex min-h-0 flex-1 items-center justify-center overflow-auto rounded-lg bg-neutral-100">
							<Show when={previewKind() === "image"}>
								<img
									src={previewUrl()}
									alt={attachment().filename}
									class="max-h-full max-w-full object-contain"
								/>
							</Show>
							<Show when={previewKind() === "pdf"}>
								<iframe
									src={previewUrl()}
									title={attachment().filename}
									class="h-full w-full border-0 bg-white"
								/>
							</Show>
							<Show when={previewKind() === "audio"}>
								<audio src={previewUrl()} controls class="w-[min(560px,90%)]" />
							</Show>
							<Show when={previewKind() === "video"}>
								<video
									src={previewUrl()}
									controls
									class="max-h-full max-w-full"
								/>
							</Show>
							<Show when={previewKind() === "text"}>
								<Show
									when={textError() || textContent()}
									fallback={
										<div class="h-full w-full space-y-3 bg-white p-5">
											<Skeleton class="h-4 w-full" />
											<Skeleton class="h-4 w-11/12" />
											<Skeleton class="h-4 w-4/5" />
										</div>
									}
								>
									<pre class="h-full w-full overflow-auto whitespace-pre-wrap p-5 text-sm text-neutral-800">
										{textError() || textContent()}
									</pre>
								</Show>
							</Show>
							<Show when={previewKind() === "unsupported"}>
								<div class="flex flex-col items-center gap-3 px-6 text-center">
									<FileWarning class="h-10 w-10 text-neutral-400" />
									<p class="text-sm text-neutral-600">
										{t("attachment.unsupported")}
									</p>
								</div>
							</Show>
						</div>

						<div class="flex shrink-0 justify-end">
							<a
								href={downloadUrl()}
								download={attachment().filename}
								class={buttonVariants()}
							>
								<ArrowDownToLine class="h-4 w-4" />
								{t("attachment.download")}
							</a>
						</div>
					</DialogContent>
				</Dialog>
			)}
		</Show>
	);
}
