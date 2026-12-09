import { useNavigate } from "@solidjs/router";
import { CalendarClock } from "lucide-solid";
import { createSignal } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api/client";
import { clearMessageDetailCache } from "@/lib/messages/detail-cache";
import { formatScheduledSendTime } from "./scheduled-send-utils";

/** Shown above a scheduled message; cancelling returns it to Drafts. */
export function ScheduledSendBanner(props: {
	messageId: string;
	scheduledAt: string;
}) {
	const { t } = useLanguage();
	const navigate = useNavigate();
	const [cancelling, setCancelling] = createSignal(false);

	async function cancelSend() {
		setCancelling(true);
		try {
			const response = await apiFetch(
				`/api/messages/${props.messageId}/cancel-schedule`,
				{ method: "POST" },
			);
			if (!response.ok) throw new Error("Unable to cancel");
			clearMessageDetailCache();
			window.dispatchEvent(new Event("copod:messages-changed"));
			navigate("/drafts");
		} catch {
			window.alert(t("schedule.cancelFailed"));
			setCancelling(false);
		}
	}

	return (
		<div class="mx-6 mb-2 flex items-center gap-3 rounded-lg bg-neutral-100 px-4 py-3 text-sm text-neutral-600">
			<CalendarClock class="h-5 w-5 shrink-0 text-neutral-500" />
			<span class="min-w-0 flex-1">
				{t("schedule.sendScheduledFor", {
					when: formatScheduledSendTime(props.scheduledAt, t),
				})}
			</span>
			<button
				type="button"
				onClick={() => void cancelSend()}
				disabled={cancelling()}
				class="shrink-0 font-medium text-blue-600 hover:underline disabled:opacity-50"
			>
				{t("schedule.cancelSend")}
			</button>
		</div>
	);
}
