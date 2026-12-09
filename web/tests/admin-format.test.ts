import { describe, expect, test } from "bun:test";
import {
	formatBytes,
	formatRelative,
	generatePassword,
	isDomainName,
	isEmailAddress,
	parseQuota,
	quotaPercent,
} from "@/lib/admin/format";

describe("formatBytes", () => {
	test("uses binary units", () => {
		expect(formatBytes(0)).toBe("0 B");
		expect(formatBytes(1536)).toBe("1.5 KB");
		expect(formatBytes(5 * 1024 ** 3)).toBe("5.0 GB");
		expect(formatBytes(512)).toBe("512 B");
	});
});

describe("parseQuota", () => {
	test("reads units, bare megabytes and unlimited", () => {
		expect(parseQuota("")).toBe(0);
		expect(parseQuota("unlimited")).toBe(0);
		expect(parseQuota("500 MB")).toBe(500 * 1024 ** 2);
		expect(parseQuota("2gb")).toBe(2 * 1024 ** 3);
		expect(parseQuota("1.5 GB")).toBe(1.5 * 1024 ** 3);
		expect(parseQuota("100")).toBe(100 * 1024 ** 2);
	});
	test("rejects nonsense", () => {
		expect(parseQuota("lots")).toBeNull();
		expect(parseQuota("-5 GB")).toBeNull();
	});
});

test("quotaPercent", () => {
	expect(quotaPercent(50, 100)).toBe(50);
	expect(quotaPercent(500, 100)).toBe(100);
	expect(quotaPercent(5, 0)).toBeNull();
});

test("formatRelative follows the language", () => {
	const now = Date.parse("2026-12-09T12:00:00Z");
	expect(formatRelative("2026-12-09T11:55:00Z", now, "en")).toBe("5 min. ago");
	expect(formatRelative("2026-12-09T14:00:00Z", now, "en")).toBe("in 2 hr.");
	expect(formatRelative("2026-12-09T11:59:50Z", now, "en")).toBe("now");
	expect(formatRelative("2026-12-09T11:55:00Z", now, "id")).toContain("5 mnt");
	expect(formatRelative(null, now)).toBe("—");
});

test("validators", () => {
	expect(isDomainName("example.com")).toBe(true);
	expect(isDomainName("nodot")).toBe(false);
	expect(isEmailAddress("a@b.co")).toBe(true);
	expect(isEmailAddress("a b@c.d")).toBe(false);
	expect(generatePassword(20)).toHaveLength(20);
});
