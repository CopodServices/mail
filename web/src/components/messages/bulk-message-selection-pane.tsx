import { CheckSquare2 } from "lucide-solid";
import { createSignal } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import type { BulkMessageAction } from "@/lib/api/types";
import { toastAction } from "@/lib/toast";
import { BulkMessageToolbar } from "./bulk-message-toolbar";
import type { BulkMessageSelectionPaneProps } from "./types";
import { runBulkMessageAction } from "./utils";

export function BulkMessageSelectionPane(props: BulkMessageSelectionPaneProps) {
	const { t } = useLanguage();
	const [pending, setPending] = createSignal(false);
	const hasUnreadSelection = () =>
		props.selectedMessages.some((message) => !message.read);

	async function runAction(action: BulkMessageAction, folderId?: string) {
		if (props.selectedMessages.length === 0) return;

		setPending(true);
		try {
			await runBulkMessageAction(
				props.selectedMessages.map((message) => message.id),
				action,
				true,
				folderId,
			);
			toastAction(
				action,
				props.selectedMessages.map((message) => message.id),
			);
			props.onClearSelection();
		} finally {
			setPending(false);
		}
	}

	return (
		<div class="flex h-full items-center justify-center p-8">
			<div class="w-full max-w-xl text-center">
				<div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-700">
					<CheckSquare2 class="h-6 w-6" />
				</div>
				<h2 class="mt-4 text-lg font-semibold text-neutral-900">
					{t("common.selectedCount", { count: props.selectedMessages.length })}
				</h2>
				<p class="mt-1 text-sm text-neutral-500">
					{t("common.chooseBulkAction")}
				</p>
				<div class="mt-5 rounded-xl border border-neutral-200 bg-white p-3 shadow-sm">
					<BulkMessageToolbar
						selectedCount={props.selectedMessages.length}
						hasUnreadSelection={hasUnreadSelection()}
						onAction={runAction}
						onClearSelection={props.onClearSelection}
						pending={pending()}
						folder={props.folder}
						hideSelectedCount
					/>
				</div>
			</div>
		</div>
	);
}
