/**
 * The few movements done from script, for elements that stay mounted or are
 * about to leave. Everything here is skipped under reduced motion.
 */

const ENTER_MS = 180;
const LEAVE_MS = 200;
/** A row the server kept after all comes back once this has passed. */
const RESTORE_MS = 4000;

function still() {
	return (
		typeof window === "undefined" ||
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

/** Settles newly shown content into place. */
export function playEnter(element: Element | null | undefined) {
	if (!element || still()) return;
	element.animate(
		[
			{ opacity: 0.3, transform: "translateY(6px)" },
			{ opacity: 1, transform: "translateY(0)" },
		],
		{ duration: ENTER_MS, easing: "ease-out" },
	);
}

/** The list rows standing for nothing but these messages. */
function rowsOf(messageIds: string[]) {
	const ids = new Set(messageIds);
	return Array.from(
		document.querySelectorAll<HTMLElement>("[data-message-row]"),
	).filter((row) =>
		(row.dataset.messageRow ?? "").split(" ").every((id) => ids.has(id)),
	);
}

export function enterMessageRows(messageIds: string[]) {
	if (still() || messageIds.length === 0) return;
	for (const row of rowsOf(messageIds)) playEnter(row);
}

/** Folds shut the rows of messages that are leaving their list. */
export async function collapseMessageRows(messageIds: string[]) {
	if (still()) return;
	const rows = rowsOf(messageIds);
	if (rows.length === 0) return;
	for (const row of rows) {
		const style = getComputedStyle(row);
		row.style.overflow = "hidden";
		const animation = row.animate(
			[
				{
					height: `${row.offsetHeight}px`,
					minHeight: style.minHeight,
					paddingTop: style.paddingTop,
					paddingBottom: style.paddingBottom,
					opacity: 1,
					transform: "translateX(0)",
				},
				{
					height: "0px",
					minHeight: "0px",
					paddingTop: "0px",
					paddingBottom: "0px",
					opacity: 0,
					transform: "translateX(32px)",
				},
			],
			{ duration: LEAVE_MS, easing: "ease-in", fill: "forwards" },
		);
		window.setTimeout(() => animation.cancel(), RESTORE_MS);
	}
	// A timer, not the animation's promise: that one stalls in a hidden tab.
	await new Promise((resolve) => window.setTimeout(resolve, LEAVE_MS));
}
