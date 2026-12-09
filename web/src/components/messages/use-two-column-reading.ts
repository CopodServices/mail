import { createStoredToggle } from "./use-stored-toggle";

export function useTwoColumnReading() {
	return createStoredToggle(
		"copod-two-column-reading",
		"copod:two-column-reading-changed",
	);
}
