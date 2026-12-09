import { useLanguage } from "@/components/language-provider";
import { EmailHtmlRenderer } from "./email-html-renderer";
import type { QuotedEmailToggleProps } from "./quoted-email-toggle-types";

export function QuotedEmailToggle(props: QuotedEmailToggleProps) {
	const { t } = useLanguage();
	return (
		<details class="email-quote-toggle">
			<summary
				aria-label={t("message.quote.toggle")}
				title={t("message.quote.title")}
			/>
			<EmailHtmlRenderer html={props.html} preserveLeadingQuote />
		</details>
	);
}
