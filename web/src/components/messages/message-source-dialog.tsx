import { CheckCircle2, Copy, Download, LoaderCircle } from "lucide-solid";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	onCleanup,
	Show,
} from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import type { MessageSourceDialogProps } from "./message-source-dialog-types";
import {
	copyMessageSource,
	downloadMessageSource,
	fetchMessageSource,
	summarizeMessageSource,
} from "./message-source-utils";

const rowClass =
	"grid gap-1 border-b border-neutral-200 px-4 py-3 last:border-b-0 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-4";

export function MessageSourceDialog(props: MessageSourceDialogProps) {
	const { t } = useLanguage();
	const [source, setSource] = createSignal<string | null>(null);
	const [error, setError] = createSignal<string | null>(null);
	const [loading, setLoading] = createSignal(false);
	const [copied, setCopied] = createSignal(false);
	const [copyError, setCopyError] = createSignal(false);
	const summary = createMemo(() => {
		const value = source();
		return value === null ? null : summarizeMessageSource(value);
	});

	createEffect(() => {
		if (!props.open) return;
		const messageId = props.messageId;
		const controller = new AbortController();
		onCleanup(() => controller.abort());
		setSource(null);
		setError(null);
		setCopied(false);
		setCopyError(false);
		setLoading(true);
		fetchMessageSource(messageId, controller.signal)
			.then((value) => {
				if (!controller.signal.aborted) setSource(value);
			})
			.catch((reason) => {
				if (!controller.signal.aborted)
					setError(
						reason instanceof Error ? reason.message : t("source.loadFailed"),
					);
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
	});

	return (
		<Dialog open={props.open} onOpenChange={props.onOpenChange}>
			<DialogContent class="max-h-[90vh] w-[min(960px,calc(100vw-32px))] overflow-y-auto">
				<DialogHeader>
					<DialogTitle>{t("source.title")}</DialogTitle>
					<DialogDescription>{t("source.description")}</DialogDescription>
				</DialogHeader>
				<Show when={loading()}>
					<div class="flex items-center gap-2 text-sm text-neutral-500">
						<LoaderCircle class="h-4 w-4 animate-spin" />
						{t("source.loading")}
					</div>
				</Show>
				<Show when={error()}>
					<p class="text-sm text-neutral-600">{error()}</p>
				</Show>
				<Show when={source() !== null && summary()}>
					<div class="space-y-5">
						<div class="overflow-hidden rounded-lg border border-neutral-200 text-sm">
							<For
								each={
									[
										["messageId", summary()!.messageId],
										["createdAt", summary()!.createdAt],
										["from", summary()!.from],
										["to", summary()!.to],
										["subject", summary()!.subject],
									] as const
								}
							>
								{([label, value]) => (
									<div class={rowClass}>
										<span class="font-medium text-neutral-700">
											{t(`source.${label}`)}
										</span>
										<span
											class={
												label === "messageId" && value
													? "break-all text-green-700"
													: "break-words text-neutral-900"
											}
										>
											{value || t("source.unavailable")}
										</span>
									</div>
								)}
							</For>
							<For each={["spf", "dkim", "dmarc"] as const}>
								{(method) => {
									const result = () => summary()![method];
									return (
										<div class={rowClass}>
											<span class="font-medium uppercase text-neutral-700">
												{method}
											</span>
											<span class="flex min-w-0 items-center gap-1.5 break-all text-neutral-900">
												<Show when={result()?.status === "PASS"}>
													<CheckCircle2
														class="h-4 w-4 shrink-0 text-green-600"
														aria-label={t("source.passed", {
															method: method.toUpperCase(),
														})}
													/>
												</Show>
												{result()
													? `${result()!.status}${result()!.detail ? ` ${result()!.detail}` : ""}`
													: t("source.noResult")}
											</span>
										</div>
									);
								}}
							</For>
						</div>
						<div class="flex flex-wrap items-center justify-between gap-3">
							<Button
								type="button"
								variant="ghost"
								size="sm"
								class="text-blue-600 hover:text-blue-700"
								onClick={() =>
									downloadMessageSource(source()!, props.messageId)
								}
							>
								<Download class="h-4 w-4" />
								{t("source.download")}
							</Button>
							<div class="flex items-center gap-2">
								<Show when={copyError()}>
									<span role="alert" class="text-xs text-red-600">
										{t("source.couldNotCopy")}
									</span>
								</Show>
								<Button
									type="button"
									size="sm"
									onClick={() => {
										void copyMessageSource(source()!)
											.then(() => {
												setCopied(true);
												setCopyError(false);
											})
											.catch(() => {
												setCopied(false);
												setCopyError(true);
											});
									}}
								>
									<Copy class="h-4 w-4" />
									{copied() ? t("source.copied") : t("source.copy")}
								</Button>
							</div>
						</div>
						<pre class="max-h-[40vh] overflow-auto rounded-lg border border-neutral-200 bg-neutral-50 p-4 font-mono text-xs leading-relaxed text-neutral-700 whitespace-pre">
							{source()}
						</pre>
					</div>
				</Show>
			</DialogContent>
		</Dialog>
	);
}
