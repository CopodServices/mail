import { X } from "lucide-solid";
import { createSignal, For, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { Label } from "@/components/ui/label";
import { getEmailAddress } from "@/lib/email/address";
import { cn } from "@/lib/utils";
import type { RecipientInputProps } from "./recipient-input-types";
import {
	getRecipientLabel,
	isValidRecipient,
	parseRecipientEntries,
} from "./recipient-utils";

/**
 * A To/Cc/Bcc row. Addresses become chips as soon as the user types a comma,
 * presses Enter or Tab, pastes a list, or leaves the field; Backspace on an
 * empty field pulls the last chip back out for editing.
 */
export function RecipientInput(props: RecipientInputProps) {
	const { t } = useLanguage();
	const [draft, setDraft] = createSignal("");
	let inputRef: HTMLInputElement | undefined;

	function commit(raw = draft()) {
		const entries = parseRecipientEntries(
			raw,
			props.value,
			props.defaultDomain,
		);
		if (entries.length > 0) props.onChange([...props.value, ...entries]);
		setDraft("");
		if (inputRef) inputRef.value = "";
	}

	function onKeyDown(event: KeyboardEvent) {
		if (
			event.key === "," ||
			event.key === ";" ||
			event.key === "Enter" ||
			(event.key === "Tab" && draft().trim())
		) {
			if (event.key !== "Tab") event.preventDefault();
			commit();
			return;
		}
		if (event.key === "Backspace" && !draft() && props.value.length > 0) {
			event.preventDefault();
			const last = props.value[props.value.length - 1];
			props.onChange(props.value.slice(0, -1));
			setDraft(last);
			if (inputRef) inputRef.value = last;
		}
	}

	return (
		<div
			class="flex min-h-9 items-center gap-2 border-b border-neutral-100 px-4 py-1"
			onClick={() => inputRef?.focus()}
		>
			<Label
				for={props.id}
				class="min-w-12 shrink-0 whitespace-nowrap text-sm text-neutral-500"
			>
				{props.label}
			</Label>
			<div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
				<For each={props.value}>
					{(entry) => (
						<span
							title={getEmailAddress(entry)}
							class={cn(
								"inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs",
								isValidRecipient(entry)
									? "border-neutral-200 bg-neutral-50 text-neutral-800"
									: "border-red-200 bg-red-50 text-red-700",
							)}
						>
							<span class="truncate">
								{getRecipientLabel(entry, props.defaultDomain)}
							</span>
							<Show when={!props.disabled}>
								<button
									type="button"
									aria-label={t("recipient.remove", {
										address: getEmailAddress(entry),
									})}
									class="rounded-full p-0.5 text-neutral-400 hover:bg-neutral-200 hover:text-neutral-700"
									onClick={(event) => {
										event.stopPropagation();
										props.onChange(
											props.value.filter((item) => item !== entry),
										);
									}}
								>
									<X class="h-3 w-3" />
								</button>
							</Show>
						</span>
					)}
				</For>
				<input
					ref={(el) => {
						inputRef = el;
						if (props.autoFocus) queueMicrotask(() => el.focus());
					}}
					id={props.id}
					onInput={(event) => {
						const next = event.currentTarget.value;
						// A pasted list should split immediately instead of waiting for a comma.
						if (/[,;]/.test(next) && next.length - draft().length > 1) {
							commit(next);
							return;
						}
						setDraft(next);
					}}
					onKeyDown={onKeyDown}
					onBlur={() => commit()}
					type="text"
					autocomplete="off"
					spellcheck={false}
					placeholder={props.value.length === 0 ? props.placeholder : undefined}
					disabled={props.disabled}
					// Native `required` would block submit while chips exist; the form checks itself.
					aria-required={props.required}
					class="h-7 min-w-32 flex-1 border-0 bg-transparent p-0 text-sm outline-none placeholder:text-neutral-400 disabled:cursor-not-allowed"
				/>
			</div>
			<Show when={props.trailing}>
				{/* Toggles live inside the clickable row; keep their clicks from refocusing this field. */}
				<div
					class="flex shrink-0 items-center gap-1 text-xs text-neutral-500"
					onClick={(event) => event.stopPropagation()}
				>
					{props.trailing}
				</div>
			</Show>
		</div>
	);
}
