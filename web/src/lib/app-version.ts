/**
 * A release is identified by the hashed entry assets its pages name: any change
 * to the bundle renames them.
 */
const ENTRY_ASSET = /\/_build\/assets\/entry-client-[\w-]+\.(?:js|css)/g;

export function entryAssets(text: string): string[] {
	return [...new Set(text.match(ENTRY_ASSET) ?? [])];
}

/** False for a response naming no entry asset, such as a proxy error page. */
export function isNewRelease(loaded: string[], latestHtml: string): boolean {
	const latest = entryAssets(latestHtml);
	return latest.length > 0 && loaded.some((asset) => !latest.includes(asset));
}
