import { useLanguage } from "@/components/language-provider";
import { SpamSettingsForm } from "@/components/settings/spam-settings-form";

export default function SettingsSpamSettingsFormPage() {
	const { t } = useLanguage();
	return (
		<div class="space-y-8 py-4">
			<section class="space-y-4">
				<div>
					<h2 class="text-xl font-semibold text-neutral-900">
						{t("settings.nav.spam")}
					</h2>
					<p class="mt-1 text-sm text-neutral-500">
						{t("settings.spam.description")}
					</p>
				</div>
				<div class="rounded-3xl bg-white p-6">
					<SpamSettingsForm />
				</div>
			</section>
		</div>
	);
}
