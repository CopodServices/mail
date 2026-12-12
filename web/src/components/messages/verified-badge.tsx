import { Popover } from "@kobalte/core/popover";
import { BadgeCheck } from "lucide-solid";
import { Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { getEmailAddress } from "@/lib/email/address";
import { cn } from "@/lib/utils";

type VerifiedBadgeProps = {
	address: string;
	class?: string;
	/** Opens the reasons on click. Leave off inside a link or a button. */
	explain?: boolean;
};

function Mark() {
	// Not text-white: the dark theme makes that fill the badge white too.
	return (
		<BadgeCheck class="h-4 w-4 fill-blue-600 text-blue-600 [&>path+path]:stroke-white" />
	);
}

/**
 * The blue checkmark. The server grants it only to mail that passed DMARC from
 * a domain holding a verified mark certificate, so the label names the domain
 * and not the display name, which anyone can choose.
 */
export function VerifiedBadge(props: VerifiedBadgeProps) {
	const { t } = useLanguage();
	const domain = () => getEmailAddress(props.address).split("@").pop() ?? "";
	const label = () => t("message.verifiedSender", { domain: domain() });
	const frame = () => cn("inline-flex shrink-0 align-text-bottom", props.class);
	return (
		<Show
			when={props.explain}
			fallback={
				<span role="img" aria-label={label()} title={label()} class={frame()}>
					<Mark />
				</span>
			}
		>
			<Popover gutter={8} placement="bottom-start">
				<Popover.Trigger
					aria-label={label()}
					title={label()}
					class={cn(frame(), "cursor-pointer rounded-full")}
				>
					<Mark />
				</Popover.Trigger>
				<Popover.Portal>
					<Popover.Content class="menu-enter z-[110] w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-neutral-200 bg-white p-4 text-left text-sm font-normal text-neutral-700 shadow-xl outline-none">
						<Popover.Title class="flex items-center gap-2 font-semibold text-neutral-900">
							<Mark />
							{t("message.verifiedTitle")}
						</Popover.Title>
						<Popover.Description class="mt-2 space-y-2">
							<p>{t("message.verifiedMark", { domain: domain() })}</p>
							<p>{t("message.verifiedDmarc", { domain: domain() })}</p>
							<p class="text-xs text-neutral-500">
								{t("message.verifiedCaution")}
							</p>
						</Popover.Description>
					</Popover.Content>
				</Popover.Portal>
			</Popover>
		</Show>
	);
}
