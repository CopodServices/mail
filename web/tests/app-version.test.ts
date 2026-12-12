/** An open tab moves to a new build only when the served page really names one. */

import { describe, expect, test } from "bun:test";
import { entryAssets, isNewRelease } from "@/lib/app-version";

const page = (hash: string) =>
	`<link href="/_build/assets/entry-client-${hash}.css"><script src="/_build/assets/entry-client-${hash}.js"></script>`;

describe("isNewRelease", () => {
	const loaded = entryAssets(page("aaa_1-B"));

	test("is false while the server serves the loaded build", () => {
		expect(isNewRelease(loaded, page("aaa_1-B"))).toBe(false);
	});

	test("is true once the entry assets are renamed", () => {
		expect(isNewRelease(loaded, page("bbb"))).toBe(true);
	});

	test("ignores a response that is not the app", () => {
		expect(isNewRelease(loaded, "<h1>502 Bad Gateway</h1>")).toBe(false);
	});
});
