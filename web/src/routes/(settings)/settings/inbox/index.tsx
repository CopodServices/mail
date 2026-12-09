import { useLanguage } from "@/components/language-provider";
import { AppearanceSettings } from "@/components/settings/appearance-settings";
import { BrowserNotificationSettings } from "@/components/settings/browser-notification-settings";
import { InboxReadingLayoutSettings } from "@/components/settings/inbox-reading-layout-settings";
import { InboxShortcutsSettings } from "@/components/settings/inbox-shortcuts-settings";
import { InboxThreadingSettings } from "@/components/settings/inbox-threading-settings";
import { MailboxDisplayNameForm } from "@/components/settings/mailbox-display-name-form";
import { MailboxSignatureForm } from "@/components/settings/mailbox-signature-form";

export default function SettingsInboxPage() {
	const { t } = useLanguage();
	return (
		<div class="space-y-8 py-4">
			<section class="space-y-4">
				<div>
					<h2 class="text-xl font-semibold text-neutral-900">
						{t("settingsPage.inbox.experience")}
					</h2>
					<p class="mt-1 text-sm text-neutral-500">
						{t("settingsPage.inbox.experienceDescription")}
					</p>
				</div>
				<div class="divide-y divide-neutral-100 rounded-3xl bg-white p-6">
					<div class="py-6 first:pt-0 last:pb-0">
						<div class="mb-4">
							<h3 class="text-base font-semibold text-neutral-900">
								{t("settingsPage.inbox.appearance")}
							</h3>
							<p class="mt-1 text-sm text-neutral-500">
								{t("settingsPage.inbox.appearanceDescription")}
							</p>
						</div>
						<AppearanceSettings />
					</div>
					<div class="py-6 first:pt-0 last:pb-0">
						<div class="mb-4">
							<h3 class="text-base font-semibold text-neutral-900">
								{t("settingsPage.inbox.readingLayout")}
							</h3>
							<p class="mt-1 text-sm text-neutral-500">
								{t("settingsPage.inbox.readingLayoutDescription")}
							</p>
						</div>
						<InboxReadingLayoutSettings />
					</div>
					<div class="py-6 first:pt-0 last:pb-0">
						<div class="mb-4">
							<h3 class="text-base font-semibold text-neutral-900">
								{t("settingsPage.inbox.threading")}
							</h3>
							<p class="mt-1 text-sm text-neutral-500">
								{t("settingsPage.inbox.threadingDescription")}
							</p>
						</div>
						<InboxThreadingSettings />
					</div>
					<div class="py-6 first:pt-0 last:pb-0">
						<div class="mb-4">
							<h3 class="text-base font-semibold text-neutral-900">
								{t("settingsPage.inbox.shortcuts")}
							</h3>
							<p class="mt-1 text-sm text-neutral-500">
								{t("settingsPage.inbox.shortcutsDescription")}
							</p>
						</div>
						<InboxShortcutsSettings />
					</div>
					<div class="py-6 first:pt-0 last:pb-0">
						<div class="mb-4">
							<h3 class="text-base font-semibold text-neutral-900">
								{t("settingsPage.inbox.displayName")}
							</h3>
							<p class="mt-1 text-sm text-neutral-500">
								{t("settingsPage.inbox.displayNameDescription")}
							</p>
						</div>
						<MailboxDisplayNameForm />
					</div>
					<div class="py-6 first:pt-0 last:pb-0">
						<div class="mb-4">
							<h3 class="text-base font-semibold text-neutral-900">
								{t("settingsPage.inbox.signature")}
							</h3>
							<p class="mt-1 text-sm text-neutral-500">
								{t("settingsPage.inbox.signatureDescription")}
							</p>
						</div>
						<MailboxSignatureForm />
					</div>
					<div class="py-6 first:pt-0 last:pb-0">
						<div class="mb-4">
							<h3 class="text-base font-semibold text-neutral-900">
								{t("settingsPage.inbox.notifications")}
							</h3>
							<p class="mt-1 text-sm text-neutral-500">
								{t("settingsPage.inbox.notificationsDescription")}
							</p>
						</div>
						<BrowserNotificationSettings />
					</div>
				</div>
			</section>
		</div>
	);
}
