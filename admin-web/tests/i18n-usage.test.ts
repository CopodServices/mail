/**
 * Every translation key the UI uses must exist in the English catalog, and
 * every English key must be used: a typo shows the raw key on screen, and a
 * stale key is a string translators pay for twice.
 */

import { expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import en from "@/lib/i18n/en.json";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const english = Object.keys(en);

function sources(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return sources(path);
		return /\.(ts|tsx)$/.test(name) && !name.endsWith(".d.ts") ? [path] : [];
	});
}

const code = sources(root)
	// The i18n library only mentions keys in its own examples.
	.filter((path) => !path.includes("/lib/i18n/"))
	.map((path) => readFileSync(path, "utf8"))
	.join("\n");

/** Keys written out as `t("a.b")`, plus the prefixes of `t(\`a.${x}\`)`. */
const literal = [...code.matchAll(/\bt\(\s*"([\w.]+)"/g)].map((m) => m[1]);
const prefixes = [...code.matchAll(/\bt\(\s*`([\w.]+)\$\{/g)].map((m) => m[1]);
// A key held in a data table (`label: "nav.overview"`).
const tabled = [...code.matchAll(/"((?:[a-z]+)\.[\w.]+)"/g)].map((m) => m[1]);

/** `foo.one` / `foo.other` are the plural variants of `foo`. */
function base(key: string): string {
	return key.replace(/\.(zero|one|two|few|many|other)$/, "");
}

test("every key the UI asks for exists", () => {
	const known = new Set([...english, ...english.map(base)]);
	expect(literal.filter((key) => !known.has(key))).toEqual([]);
	for (const prefix of prefixes) {
		expect(english.some((key) => key.startsWith(prefix))).toBe(true);
	}
});

test("no English key goes unused", () => {
	const used = new Set([...literal, ...tabled].map(base));
	const unused = english.filter(
		(key) =>
			!used.has(base(key)) &&
			!prefixes.some((prefix) => key.startsWith(prefix)),
	);
	expect(unused).toEqual([]);
});
