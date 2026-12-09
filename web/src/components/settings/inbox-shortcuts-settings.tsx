import { createSignal, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { useShortcuts } from "@/components/shortcuts";
import { Switch } from "@/components/ui/switch";

export function InboxShortcutsSettings() {
	const { t } = useLanguage();
	const shortcuts = useShortcuts();
	const [saving, setSaving] = createSignal(false);
	const [saveError, setSaveError] = createSignal<string | null>(null);

	return (
		<div>
			<label class="flex items-start gap-3 rounded-xl bg-neutral-50 p-4">
				<span class="flex-1">
					<span class="block text-sm font-medium text-neutral-900">
						{t("settings.shortcuts.title")}
					</span>
					<span class="mt-1 block text-sm text-neutral-500">
						{t("settings.shortcuts.description")}
					</span>
				</span>
				<Switch
					checked={shortcuts.shortcutsEnabled}
					disabled={shortcuts.shortcutsPreferenceLoading || saving()}
					onCheckedChange={(enabled) => {
						setSaving(true);
						setSaveError(null);
						void shortcuts
							.setShortcutsEnabled(enabled)
							.catch((error) =>
								setSaveError(
									error instanceof Error
										? error.message
										: t("settings.shortcuts.failed"),
								),
							)
							.finally(() => setSaving(false));
					}}
					aria-label={t("settings.shortcuts.enable")}
				/>
			</label>
			<Show when={saveError() || shortcuts.shortcutsPreferenceError}>
				<p class="mt-2 px-4 text-sm text-red-600">
					{saveError() || shortcuts.shortcutsPreferenceError}
				</p>
			</Show>
		</div>
	);
}
