import { useLanguage } from "@/components/language-provider";
import { useConversationView } from "@/components/messages/use-conversation-view";
import { useLatestMessagesFirst } from "@/components/messages/use-latest-messages-first";
import { Switch } from "@/components/ui/switch";

export function InboxThreadingSettings() {
	const { t } = useLanguage();
	const [conversationView, setConversationView] = useConversationView();
	const [latestMessagesFirst, setLatestMessagesFirst] =
		useLatestMessagesFirst();

	return (
		<div class="space-y-3">
			<label class="flex items-start gap-3 rounded-xl bg-neutral-50 p-4">
				<span class="flex-1">
					<span class="block text-sm font-medium text-neutral-900">
						{t("settings.threading.groupTitle")}
					</span>
					<span class="mt-1 block text-sm text-neutral-500">
						{t("settings.threading.groupDescription")}
					</span>
				</span>
				<Switch
					checked={conversationView()}
					onCheckedChange={setConversationView}
				/>
			</label>
			<label class="flex items-start gap-3 rounded-xl bg-neutral-50 p-4">
				<span class="flex-1">
					<span class="block text-sm font-medium text-neutral-900">
						{t("settings.threading.latestTitle")}
					</span>
					<span class="mt-1 block text-sm text-neutral-500">
						{t("settings.threading.latestDescription")}
					</span>
				</span>
				<Switch
					checked={latestMessagesFirst()}
					onCheckedChange={setLatestMessagesFirst}
				/>
			</label>
		</div>
	);
}
