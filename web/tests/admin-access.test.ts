import { describe, expect, test } from "bun:test";
import { can, canIn, domainsFor } from "../src/lib/admin/access";
import type { AdminSession } from "../src/lib/admin/types";

const session: AdminSession = {
	actor: "a@x.test",
	isMaster: false,
	hasMailbox: true,
	permissions: {
		"queue.read": { all: true, domains: [] },
		"mailboxes.read": { all: false, domains: ["x.test"] },
	},
};

describe("permission helpers", () => {
	test("can follows what is held, not what is hidden", () => {
		expect(can(session, "queue.read")).toBe(true);
		expect(can(session, "queue.manage")).toBe(false);
	});

	test("canIn honours the domain list", () => {
		expect(canIn(session, "mailboxes.read", "X.test")).toBe(true);
		expect(canIn(session, "mailboxes.read", "y.test")).toBe(false);
		expect(canIn(session, "queue.read", "anything.test")).toBe(true);
		expect(canIn(session, "mailboxes.delete", "x.test")).toBe(false);
	});

	test("domainsFor is null for every domain and empty for none", () => {
		expect(domainsFor(session, "queue.read")).toBeNull();
		expect(domainsFor(session, "mailboxes.read")).toEqual(["x.test"]);
		expect(domainsFor(session, "roles.manage")).toEqual([]);
	});
});
