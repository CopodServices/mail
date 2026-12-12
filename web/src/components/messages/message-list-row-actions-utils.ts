import type { MessageCountsDelta } from "@/hooks/types";
import { apiFetch } from "@/lib/api/client";
import { setMessageStarred } from "@/lib/api/endpoints";
import type { TranslationKey } from "@/lib/i18n/types";
import { collapseMessageRows } from "@/lib/motion";
import {
	dateFromZonedFields,
	formatUserDateTimeLocal,
	getUserTimeZone,
	parseUserDateTimeLocal,
	zonedDateFields,
} from "@/lib/time/utils";
import { aboutMessages, showToast } from "@/lib/toast";

type SnoozePreset = {
	labelKey: TranslationKey;
	value: string;
};

function formatSnoozeDateTime(date: Date): string {
	return formatUserDateTimeLocal(date);
}

export function getSnoozePresets(now = new Date()): SnoozePreset[] {
	const today = zonedDateFields(now, getUserTimeZone());
	const tomorrow = new Date(today);
	tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
	const nextWeek = new Date(today);
	nextWeek.setUTCDate(nextWeek.getUTCDate() + 7);
	const nextMonth = new Date(today);
	nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);

	return [
		{
			labelKey: "snooze.tomorrow",
			value: formatSnoozeDateTime(
				dateFromZonedFields(tomorrow, getUserTimeZone()),
			),
		},
		{
			labelKey: "snooze.nextWeek",
			value: formatSnoozeDateTime(
				dateFromZonedFields(nextWeek, getUserTimeZone()),
			),
		},
		{
			labelKey: "snooze.nextMonth",
			value: formatSnoozeDateTime(
				dateFromZonedFields(nextMonth, getUserTimeZone()),
			),
		},
	];
}

export async function snoozeMessage(messageId: string, snoozedUntil: string) {
	const parsed = parseUserDateTimeLocal(snoozedUntil);
	if (!parsed) throw new Error("Choose a valid snooze time");
	const response = await apiFetch(`/api/messages/${messageId}/snooze`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ snoozed_until: parsed.toISOString() }),
	});
	if (!response.ok) throw new Error("Unable to snooze message");
	showToast("toast.snoozed", aboutMessages([messageId]));
	await collapseMessageRows([messageId]);
	window.dispatchEvent(new Event("copod:messages-changed"));
}

export function isMessageSnoozed(snoozedUntil?: string | null): boolean {
	return !!snoozedUntil && new Date(snoozedUntil) > new Date();
}

export async function unsnoozeMessage(messageId: string) {
	const response = await apiFetch(`/api/messages/${messageId}/snooze`, {
		method: "DELETE",
	});
	if (!response.ok) throw new Error("Unable to unsnooze message");
	showToast("toast.unsnoozed", aboutMessages([messageId]));
	window.dispatchEvent(new Event("copod:messages-changed"));
}

export async function toggleMessageStar(messageId: string, starred: boolean) {
	const value = await setMessageStarred(messageId, starred);
	// A star changes the Starred list as well as its count, so both caches drop.
	window.dispatchEvent(new Event("copod:messages-changed"));
	return value;
}

export function dispatchMessageCountsDelta(detail: MessageCountsDelta) {
	window.dispatchEvent(
		new CustomEvent<MessageCountsDelta>("copod:message-counts-delta", {
			detail,
		}),
	);
}
