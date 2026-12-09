import { useLanguage } from "@/components/language-provider";
import { useTwoColumnReading } from "@/components/messages/use-two-column-reading";
import { Switch } from "@/components/ui/switch";

export function InboxReadingLayoutSettings() {
	const { t } = useLanguage();
	const [twoColumnReading, setTwoColumnReading] = useTwoColumnReading();

	return (
		<label class="flex items-start gap-3 rounded-xl bg-neutral-50 p-4">
			<span class="flex-1">
				<span class="block text-sm font-medium text-neutral-900">
					{t("settings.reading.title")}
				</span>
				<span class="mt-1 block text-sm text-neutral-500">
					{t("settings.reading.description")}
				</span>
			</span>
			<Switch
				checked={twoColumnReading()}
				onCheckedChange={setTwoColumnReading}
				aria-label={t("settings.reading.title")}
			/>
		</label>
	);
}
