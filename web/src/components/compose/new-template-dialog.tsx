import { createSignal, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api/client";
import { textToHtml } from "./rich-text-utils";
import type { NewTemplateDialogProps } from "./template-types";

export function NewTemplateDialog(props: NewTemplateDialogProps) {
	const { t } = useLanguage();
	const [title, setTitle] = createSignal("");
	const [content, setContent] = createSignal("");
	const [saving, setSaving] = createSignal(false);
	const [error, setError] = createSignal("");

	async function save() {
		setSaving(true);
		setError("");
		try {
			const response = await apiFetch("/api/templates", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					mailbox_id: props.mailboxId ?? null,
					from: props.from,
					title: title(),
					text: content(),
					html: textToHtml(content()),
				}),
			});
			if (!response.ok) {
				setError(
					(
						(await response.json().catch(() => null)) as {
							error?: string;
						} | null
					)?.error ?? t("template.saveFailed"),
				);
				return;
			}
			props.onOpenChange(false);
			setTitle("");
			setContent("");
		} catch {
			setError(t("template.saveFailed"));
		} finally {
			setSaving(false);
		}
	}

	return (
		<Dialog open={props.open} onOpenChange={props.onOpenChange}>
			<DialogContent class="max-h-[calc(100vh-4rem)] overflow-y-auto">
				<DialogHeader>
					<DialogTitle>{t("template.new")}</DialogTitle>
				</DialogHeader>
				<form
					class="space-y-4"
					onSubmit={(event) => {
						event.preventDefault();
						void save();
					}}
				>
					<div class="space-y-1.5">
						<Label for="template-title">{t("template.title")}</Label>
						<Input
							id="template-title"
							value={title()}
							onInput={(event) => setTitle(event.currentTarget.value)}
							maxLength={200}
							required
						/>
					</div>
					<div class="space-y-1.5">
						<Label for="template-content">{t("template.content")}</Label>
						<Textarea
							id="template-content"
							value={content()}
							onInput={(event) => setContent(event.currentTarget.value)}
							rows={8}
							required
						/>
					</div>
					<Show when={error()}>
						<p class="text-sm text-red-600">{error()}</p>
					</Show>
					<Button
						type="submit"
						disabled={saving() || !title().trim() || !content().trim()}
					>
						{saving() ? t("template.saving") : t("template.save")}
					</Button>
				</form>
			</DialogContent>
		</Dialog>
	);
}
