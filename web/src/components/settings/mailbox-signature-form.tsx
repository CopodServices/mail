import { Maximize2 } from "lucide-solid";
import { createEffect, createSignal, on, Show } from "solid-js";
import { RichTextEditor } from "@/components/compose/rich-text-editor";
import type { InsertedMedia } from "@/components/compose/rich-text-editor-types";
import {
	hasMeaningfulHtml,
	textToHtml,
} from "@/components/compose/rich-text-utils";
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { apiFetch } from "@/lib/api/client";
import { prepareInlineImage, readAsDataUrl } from "@/lib/email/media";

/** 2 MB of pictures, as the base64 they are stored in. */
const MAX_SIGNATURE_LENGTH = 2_800_000;

/** A signature saved as plain text before the editor took markup. */
function toEditorHtml(signature: string | null | undefined): string {
	const value = signature ?? "";
	return /<\/?[a-z][a-z0-9]*[\s>/]/i.test(value) ? value : textToHtml(value);
}

/**
 * The signature the composer appends to new messages from this mailbox.
 * Saving updates the selected mailbox so compose picks it up immediately.
 */
export function MailboxSignatureForm() {
	const { t } = useLanguage();
	const mailbox = useSelectedMailbox();
	const [value, setValue] = createSignal(
		toEditorHtml(mailbox.selectedMailbox?.signature),
	);
	const [enlarged, setEnlarged] = createSignal(false);
	const [saving, setSaving] = createSignal(false);
	const [status, setStatus] = createSignal<
		"idle" | "saved" | "failed" | "tooLarge" | "badImage"
	>("idle");

	createEffect(
		on(
			[
				() => mailbox.selectedMailbox?.id,
				() => mailbox.selectedMailbox?.signature,
			],
			() => {
				setValue(toEditorHtml(mailbox.selectedMailbox?.signature));
			},
			{ defer: true },
		),
	);
	createEffect(
		on(
			() => mailbox.selectedMailbox?.id,
			() => setStatus("idle"),
		),
	);

	// Pictures live inside the signature itself; it has no draft to hold them.
	async function addImages(files: File[]): Promise<InsertedMedia[]> {
		setStatus("idle");
		const added: InsertedMedia[] = [];
		let length = value().length;
		for (const file of files) {
			const image = await prepareInlineImage(file);
			if (!image) {
				setStatus("badImage");
				continue;
			}
			const src = await readAsDataUrl(image);
			length += src.length;
			if (length > MAX_SIGNATURE_LENGTH) {
				setStatus("tooLarge");
				break;
			}
			added.push({ kind: "image", src, name: file.name });
		}
		return added;
	}

	async function save() {
		const selected = mailbox.selectedMailbox;
		if (!selected) return;
		const address = `${selected.localPart}@${selected.hostname}`;
		const signature = hasMeaningfulHtml(value()) ? value() : null;
		if (signature && signature.length > MAX_SIGNATURE_LENGTH) {
			setStatus("tooLarge");
			return;
		}
		setSaving(true);
		setStatus("idle");
		try {
			const response = await apiFetch(
				`/api/mailboxes/${encodeURIComponent(address)}`,
				{
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ signature }),
				},
			);
			if (!response.ok) throw new Error("save failed");
			mailbox.setSelectedMailbox({ ...selected, signature });
			setStatus("saved");
		} catch {
			setStatus("failed");
		} finally {
			setSaving(false);
		}
	}

	const editor = (id: string) => (
		<RichTextEditor
			id={id}
			value={value()}
			onChange={(html) => {
				setValue(html);
				setStatus("idle");
			}}
			placeholder={t("settings.signature.placeholder")}
			media={{ accept: "image/*", add: addImages }}
		/>
	);

	const actions = () => (
		<div class="flex flex-wrap items-center gap-3">
			<Button type="button" onClick={() => void save()} disabled={saving()}>
				{t("settings.signature.save")}
			</Button>
			<Show when={status() === "saved"}>
				<span class="text-sm text-neutral-500">
					{t("settings.signature.saved")}
				</span>
			</Show>
			<Show when={status() === "failed"}>
				<span class="text-sm text-red-600">
					{t("settings.signature.saveFailed")}
				</span>
			</Show>
			<Show when={status() === "tooLarge"}>
				<span class="text-sm text-red-600">
					{t("settings.signature.tooLarge")}
				</span>
			</Show>
			<Show when={status() === "badImage"}>
				<span class="text-sm text-red-600">
					{t("settings.signature.badImage")}
				</span>
			</Show>
		</div>
	);

	return (
		<Show when={mailbox.selectedMailbox}>
			<div class="space-y-3">
				<div class="flex justify-end">
					<Button
						type="button"
						variant="ghost"
						size="sm"
						onClick={() => setEnlarged(true)}
					>
						<Maximize2 class="h-4 w-4" />
						{t("settings.signature.enlarge")}
					</Button>
				</div>
				{/* One editor at a time: the dialog takes it over while it is open. */}
				<div class="flex h-[400px] min-h-80 resize-y flex-col overflow-hidden rounded-xl border border-neutral-200">
					<Show when={!enlarged()}>{editor("signature")}</Show>
				</div>
				{actions()}
			</div>
			<Dialog open={enlarged()} onOpenChange={setEnlarged}>
				<DialogContent class="flex h-[86vh] w-[min(980px,calc(100vw-32px))] flex-col gap-3">
					<DialogHeader class="mb-0">
						<DialogTitle>{t("settingsPage.inbox.signature")}</DialogTitle>
					</DialogHeader>
					<div class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-neutral-200">
						{editor("signature-large")}
					</div>
					{actions()}
				</DialogContent>
			</Dialog>
		</Show>
	);
}
