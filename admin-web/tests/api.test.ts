import { describe, expect, test } from "bun:test";
import { apiPath, problemMessage, query } from "@/lib/api/client";
import { csrfHeaders, loginHref, safeNext } from "@/lib/api/session";

describe("session helpers", () => {
	test("csrf header only on writes", () => {
		const cookie = "a=1; cpod_admin_csrf=tok%2B1";
		expect(csrfHeaders("GET", cookie)).toEqual({});
		expect(csrfHeaders("post", cookie)).toEqual({ "X-CSRF-Token": "tok+1" });
		expect(csrfHeaders("POST", "a=1")).toEqual({});
	});
	test("safeNext keeps to same-site paths", () => {
		expect(safeNext("/mailboxes/?domain=a.test")).toBe(
			"/mailboxes/?domain=a.test",
		);
		for (const bad of [
			"//evil.test",
			"https://evil.test",
			"/\\evil",
			"/login/",
			null,
			"",
		]) {
			expect(safeNext(bad)).toBe("/");
		}
	});
	test("loginHref carries the wanted page", () => {
		expect(loginHref("/queue/")).toBe("/login/?next=%2Fqueue%2F");
		expect(loginHref("/")).toBe("/login/");
	});
});

describe("api helpers", () => {
	test("segments are encoded one by one", () => {
		expect(apiPath("mailboxes", "a@b.test")).toBe("/api/mailboxes/a%40b.test");
		expect(apiPath("domains", "../x")).toBe("/api/domains/..%2Fx");
	});
	test("query drops empty values", () => {
		expect(query({ status: "failed", q: "", cursor: null, limit: 50 })).toBe(
			"?status=failed&limit=50",
		);
		expect(query({})).toBe("");
	});
	test("problem messages prefer the detail", () => {
		expect(problemMessage(409, { detail: "taken", title: "Conflict" })).toBe(
			"taken",
		);
		expect(problemMessage(500, null)).toBe("Request failed (500)");
		expect(problemMessage(0, null)).toBe("The admin API is unreachable");
	});
});
