import { ComposeForm } from "@/components/compose/compose-form";
import { useLanguage } from "@/components/language-provider";

export default function ComposePage() {
	const { t } = useLanguage();
	return (
		<div class="h-full overflow-auto p-8">
			<div class="mb-6">
				<h1 class="text-2xl font-normal text-neutral-900">
					{t("compose.pageTitle")}
				</h1>
				<p class="mt-1 text-sm text-neutral-500">
					{t("compose.pageDescription")}
				</p>
			</div>
			<ComposeForm mode="page" />
		</div>
	);
}
