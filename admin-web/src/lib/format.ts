/** Display helpers shared by the admin pages. Pure, so they are unit-tested. */

const UNITS = ["B", "KB", "MB", "GB", "TB"] as const;
const UNIT_BYTES: Record<string, number> = {
	B: 1,
	KB: 1024,
	MB: 1024 ** 2,
	GB: 1024 ** 3,
	TB: 1024 ** 4,
};

/** 1536 -> "1.5 KB"; binary units, one decimal under 10. */
export function formatBytes(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
	let value = bytes;
	let unit = 0;
	while (value >= 1024 && unit < UNITS.length - 1) {
		value /= 1024;
		unit += 1;
	}
	const rounded = value < 10 && unit > 0 ? value.toFixed(1) : Math.round(value);
	return `${rounded} ${UNITS[unit]}`;
}

/**
 * Reads a quota typed by an admin: "", "0" or "unlimited" -> 0 (unlimited),
 * "500 MB" / "2gb" / "1.5 GB" -> bytes, a bare number -> megabytes.
 * Returns null when it cannot be read.
 */
export function parseQuota(input: string): number | null {
	const text = input.trim().toUpperCase();
	if (text === "" || text === "0" || text === "UNLIMITED") return 0;
	const match = text.match(/^(\d+(?:\.\d+)?)\s*(B|KB|MB|GB|TB)?$/);
	if (!match) return null;
	const amount = Number(match[1]);
	const unit = match[2] ?? "MB";
	const bytes = Math.round(amount * UNIT_BYTES[unit]);
	return Number.isSafeInteger(bytes) ? bytes : null;
}

/** The quota as an admin would type it back: 0 -> "", else "2 GB". */
export function quotaInput(bytes: number): string {
	return bytes > 0 ? formatBytes(bytes) : "";
}

/** Share of the quota used, 0-100; null for an unlimited mailbox. */
export function quotaPercent(used: number, quota: number): number | null {
	if (quota <= 0) return null;
	return Math.min(100, Math.round((used / quota) * 100));
}

export function formatDateTime(value: string | null | undefined): string {
	if (!value) return "—";
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return "—";
	return date.toLocaleString(undefined, {
		year: "numeric",
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
}

/** "3 min ago", "in 2 h"; falls back to the date past a week. */
export function formatRelative(
	value: string | null | undefined,
	now: number = Date.now(),
): string {
	if (!value) return "—";
	const time = new Date(value).getTime();
	if (Number.isNaN(time)) return "—";
	const seconds = Math.round((time - now) / 1000);
	const abs = Math.abs(seconds);
	const say = (amount: number, unit: string) =>
		seconds < 0 ? `${amount} ${unit} ago` : `in ${amount} ${unit}`;
	if (abs < 45) return seconds < 0 ? "just now" : "in a moment";
	if (abs < 3600) return say(Math.round(abs / 60), "min");
	if (abs < 86400) return say(Math.round(abs / 3600), "h");
	if (abs < 7 * 86400) return say(Math.round(abs / 86400), "d");
	return formatDateTime(value);
}

export function formatNumber(value: number | null | undefined): string {
	return typeof value === "number" ? value.toLocaleString() : "—";
}

/** A random mailbox password the admin can hand over: 16 unambiguous chars. */
export function generatePassword(length = 16): string {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789-_";
	const bytes = new Uint8Array(length);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

/** True for something that looks like a single email address. */
export function isEmailAddress(value: string): boolean {
	return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value.trim());
}

/** True for a plausible domain name: labels separated by dots. */
export function isDomainName(value: string): boolean {
	return /^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(
		value.trim(),
	);
}
