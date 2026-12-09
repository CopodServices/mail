import { type Accessor, createEffect, onCleanup } from "solid-js";
import type { ShortcutDefinition } from "./types";

interface UseHotkeysOptions {
	enabled?: Accessor<boolean>;
}

function isTypingInInput(target: EventTarget | null): boolean {
	if (!target || !(target instanceof HTMLElement)) return false;
	const tagName = target.tagName.toUpperCase();
	const isInputOrTextarea =
		tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT";
	const isContentEditable =
		target.isContentEditable ||
		target.getAttribute("contenteditable") === "true";
	return isInputOrTextarea || isContentEditable;
}

function matchModifiers(
	e: KeyboardEvent,
	shortcut: ShortcutDefinition,
): boolean {
	const requiresCtrl = shortcut.modifiers?.includes("ctrl");
	const requiresMeta = shortcut.modifiers?.includes("meta");
	const requiresAlt = shortcut.modifiers?.includes("alt");
	const requiresShift = shortcut.modifiers?.includes("shift");

	const hasCtrl = e.ctrlKey;
	const hasMeta = e.metaKey;
	const hasAlt = e.altKey;
	const hasShift = e.shiftKey;

	if (requiresCtrl && requiresMeta) {
		if (!hasCtrl && !hasMeta) return false;
	} else if (requiresCtrl && !hasCtrl) {
		return false;
	} else if (requiresMeta && !hasMeta) {
		return false;
	}

	if (requiresAlt && !hasAlt) return false;
	if (requiresShift && !hasShift) return false;

	if (!requiresCtrl && !requiresMeta && (hasCtrl || hasMeta)) return false;
	if (!requiresAlt && hasAlt) return false;

	return true;
}

export function useHotkeys(
	shortcuts: Accessor<ShortcutDefinition[]>,
	options: UseHotkeysOptions = {},
) {
	let sequenceBuffer: string[] = [];
	let sequenceTimer: ReturnType<typeof setTimeout> | null = null;

	createEffect(() => {
		if (options.enabled && !options.enabled()) return;

		const handleKeyDown = (e: KeyboardEvent) => {
			const isInput = isTypingInInput(e.target);
			const key = e.key.toLowerCase();

			// Always allow Cmd+K / Ctrl+K
			if ((e.metaKey || e.ctrlKey) && key === "k") {
				const cmdK = shortcuts().find(
					(s) =>
						s.key.toLowerCase() === "k" &&
						(s.modifiers?.includes("meta") || s.modifiers?.includes("ctrl")),
				);
				if (cmdK) {
					e.preventDefault();
					cmdK.action();
					return;
				}
			}

			if (isInput) {
				if (e.key === "Escape") {
					const esc = shortcuts().find(
						(s) =>
							s.key.toLowerCase() === "escape" || s.key.toLowerCase() === "esc",
					);
					if (esc) esc.action();
				}
				return;
			}

			// Handle sequence buffer
			sequenceBuffer.push(key);

			if (sequenceTimer) {
				clearTimeout(sequenceTimer);
			}

			sequenceTimer = setTimeout(() => {
				sequenceBuffer = [];
			}, 800);

			const currentSequence = sequenceBuffer.join(" ");
			const sequenceMatch = shortcuts().find(
				(s) => s.key.toLowerCase() === currentSequence,
			);

			if (sequenceMatch) {
				e.preventDefault();
				sequenceBuffer = [];
				sequenceMatch.action();
				return;
			}

			const singleMatch = shortcuts().find((s) => {
				if (s.key === "?" && e.key === "?") return true;
				if (s.key === "/" && e.key === "/") return true;
				if (s.key === "#" && e.key === "#") return true;

				if (s.key.toLowerCase() !== key) return false;
				return matchModifiers(e, s);
			});

			if (singleMatch) {
				e.preventDefault();
				sequenceBuffer = [];
				singleMatch.action();
			}
		};

		window.addEventListener("keydown", handleKeyDown);
		onCleanup(() => {
			window.removeEventListener("keydown", handleKeyDown);
			if (sequenceTimer) {
				clearTimeout(sequenceTimer);
			}
		});
	});
}
