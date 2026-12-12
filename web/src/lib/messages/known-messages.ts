/**
 * Who and what each loaded message is, so a notification can name it when the
 * action that raised it only carried the id (a drag, a snooze, a bulk action).
 */
export type KnownMessage = {
	subject: string | null;
	from: string;
	to: string;
	direction: string;
};

const LIMIT = 1000;
const known = new Map<string, KnownMessage>();

export function rememberMessage(id: string, message: KnownMessage) {
	// Reinserting keeps the most recently seen at the end, the oldest first out.
	known.delete(id);
	known.set(id, message);
	if (known.size > LIMIT) known.delete(known.keys().next().value as string);
}

export function knownMessage(id: string): KnownMessage | undefined {
	return known.get(id);
}
