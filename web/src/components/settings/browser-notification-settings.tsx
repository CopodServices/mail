import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { Switch } from "@/components/ui/switch";
import {
	areBrowserNotificationsEnabled,
	setBrowserNotificationsEnabled,
} from "@/hooks/message-realtime-utils";

export function BrowserNotificationSettings() {
	const { t } = useLanguage();
	const [permission, setPermission] = createSignal<
		NotificationPermission | "unsupported"
	>("unsupported");
	const [enabled, setEnabled] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);

	onMount(() => {
		const refresh = () => {
			setPermission(
				typeof Notification === "undefined"
					? "unsupported"
					: Notification.permission,
			);
			setEnabled(areBrowserNotificationsEnabled());
		};
		refresh();
		window.addEventListener("focus", refresh);
		window.addEventListener("storage", refresh);
		onCleanup(() => {
			window.removeEventListener("focus", refresh);
			window.removeEventListener("storage", refresh);
		});
	});

	return (
		<div>
			<label class="flex items-start gap-3 rounded-xl bg-neutral-50 p-4">
				<span class="flex-1">
					<span class="block text-sm font-medium text-neutral-900">
						{t("settings.notifications.title")}
					</span>
					<span class="mt-1 block text-sm text-neutral-500">
						{t("settings.notifications.description")}
					</span>
				</span>
				<Switch
					checked={permission() === "granted" && enabled()}
					disabled={permission() === "unsupported" || permission() === "denied"}
					onCheckedChange={(nextEnabled) => {
						setError(null);
						if (!nextEnabled) {
							try {
								setBrowserNotificationsEnabled(false);
								setEnabled(false);
							} catch {
								setError(t("settings.notifications.saveFailed"));
							}
							return;
						}
						void (async () => {
							try {
								const current = permission();
								const nextPermission =
									current === "granted"
										? current
										: await Notification.requestPermission();
								setPermission(nextPermission);
								if (nextPermission !== "granted") return;
								setBrowserNotificationsEnabled(true);
								setEnabled(true);
							} catch {
								setError(t("settings.notifications.enableFailed"));
							}
						})();
					}}
					aria-label={t("settings.notifications.enable")}
				/>
			</label>
			<Show when={permission() === "denied"}>
				<p class="mt-2 px-4 text-sm text-neutral-500">
					{t("settings.notifications.blocked")}
				</p>
			</Show>
			<Show when={permission() === "unsupported"}>
				<p class="mt-2 px-4 text-sm text-neutral-500">
					{t("settings.notifications.unavailable")}
				</p>
			</Show>
			<Show when={error()}>
				<p class="mt-2 px-4 text-sm text-red-600">{error()}</p>
			</Show>
		</div>
	);
}
