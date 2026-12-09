import { useLanguage } from "@/components/language-provider";
import { ClientConnectionSettings } from "@/components/settings/client-connection-settings";

export default function SettingsClientConnectionSettingsPage() {
	const { t } = useLanguage();
	return (
		<div class="space-y-8 py-4">
			<section class="space-y-4">
				<div>
					<h2 class="text-xl font-semibold text-neutral-900">
						{t("settings.nav.clients")}
					</h2>
				</div>
				<div class="rounded-3xl bg-white p-6">
					<ClientConnectionSettings />
				</div>
			</section>
		</div>
	);
}
