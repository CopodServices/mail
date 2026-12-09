import { TriangleAlert } from "lucide-solid";
import { createSignal, Show } from "solid-js";
import { useMailboxStorage } from "@/hooks/use-mailbox-storage";
import { cn } from "@/lib/utils";
import { useLanguage } from "./language-provider";
import { useSelectedMailbox } from "./mailbox-provider";
import { formatStorageBytes, storagePercent } from "./sidebar-footer-utils";

/** Used share at which the warning card appears (under 10% left). */
const WARN_AT = 90;

/** A card above the mail list once the selected mailbox is nearly out of room. */
export function StorageWarning() {
	const { t } = useLanguage();
	const mailbox = useSelectedMailbox();
	const storage = useMailboxStorage(
		() => mailbox.selectedMailbox?.id,
		() => !mailbox.isLoading,
	);
	const [dismissed, setDismissed] = createSignal<string | null>(null);

	const state = () => {
		const current = storage();
		if (!current) return null;
		const percent = storagePercent(current.usedBytes, current.quotaBytes);
		if (percent === null || percent < WARN_AT) return null;
		return { percent, current };
	};
	const key = () => mailbox.selectedMailbox?.id ?? "";

	return (
		<Show when={state() && dismissed() !== key() ? state() : null}>
			{(info) => (
				<div
					role="status"
					class={cn(
						"mx-2 mb-2 flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm md:mx-0 md:me-4",
						info().percent >= 100
							? "border-red-200 bg-red-50 text-red-900"
							: "border-amber-200 bg-amber-50 text-amber-900",
					)}
				>
					<TriangleAlert class="mt-0.5 h-4 w-4 shrink-0" />
					<div class="min-w-0 flex-1">
						<p class="font-medium">
							{info().percent >= 100
								? t("storage.full.title")
								: t("storage.nearlyFull.title", {
										percent: String(info().percent),
									})}
						</p>
						<p class="mt-0.5 opacity-80">
							{t("storage.nearlyFull.body", {
								used: formatStorageBytes(info().current.usedBytes),
								quota: formatStorageBytes(info().current.quotaBytes),
							})}
						</p>
					</div>
					<button
						type="button"
						class="shrink-0 rounded px-2 py-0.5 text-xs font-medium hover:bg-black/5"
						onClick={() => setDismissed(key())}
					>
						{t("storage.dismiss")}
					</button>
				</div>
			)}
		</Show>
	);
}
