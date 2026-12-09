import {
	AlarmClock,
	AtSign,
	Ban,
	Globe,
	Link2,
	TriangleAlert,
	Type,
} from "lucide-solid";
import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { useLanguage } from "@/components/language-provider";
import type { LucideIcon } from "@/lib/icon-types";
import { cn } from "@/lib/utils";
import type {
	SpamScoreDetailsProps,
	SpamVerdict,
} from "./spam-score-details-types";
import {
	parseSpamSignals,
	type SpamSignal,
	scorePercent,
} from "./spam-score-utils";

type VerdictStyle = {
	/** The rounded badge that names the verdict. */
	badge: string;
	/** The status dot and gauge fill. */
	dot: string;
	/** The colour of the gauge fill. */
	bar: string;
};

const VERDICTS: Record<SpamVerdict, VerdictStyle> = {
	inbox: {
		badge: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
		dot: "bg-emerald-500",
		bar: "bg-emerald-500",
	},
	suspicious: {
		badge: "bg-amber-50 text-amber-800 ring-amber-600/25",
		dot: "bg-amber-500",
		bar: "bg-amber-500",
	},
	spam: {
		badge: "bg-red-50 text-red-700 ring-red-600/20",
		dot: "bg-red-500",
		bar: "bg-red-500",
	},
};

/** Icons for the tag families the engine emits; anything else gets a generic shield. */
const SIGNAL_ICONS: Array<{ match: RegExp; icon: LucideIcon }> = [
	{ match: /URL|LINK|SHORTENER/, icon: Link2 },
	{ match: /IPREV|RDNS|HELO|RECEIVED|RELAY|FORGED/, icon: Globe },
	{ match: /CLOCK|HOUR|TIME|DATE/, icon: AlarmClock },
	{ match: /SUBJECT|CAPS|FONT|SHOUT|HEADER/, icon: Type },
	{ match: /SPF|DKIM|DMARC|FROM|SENDER|ENVELOPE|AT_/, icon: AtSign },
	{ match: /BLOCK|BLACKLIST|DNSBL|RBL|QUARANTINE|BAN/, icon: Ban },
	{ match: /BAYES|CLASSIFIER|CONTENT|BODY|TOKEN/, icon: TriangleAlert },
];

function iconFor(name: string): LucideIcon {
	for (const { match, icon } of SIGNAL_ICONS) {
		if (match.test(name)) return icon;
	}
	return Link2;
}

/**
 * The spam verdict for an open message, as one compact strip above the body:
 * a status dot, the score, the verdict, a slim gauge, and the detector tags
 * that fed the score.
 */
export function SpamScoreDetails(props: SpamScoreDetailsProps) {
	const { t } = useLanguage();
	const tags = () => parseSpamSignals(props.signals);
	const band = () => VERDICTS[props.verdict ?? "inbox"];
	const label = () =>
		props.verdict === "spam"
			? t("spam.verdict.spam")
			: props.verdict === "suspicious"
				? t("spam.verdict.suspicious")
				: t("spam.verdict.inbox");
	const fill = () => (props.score == null ? 0 : scorePercent(props.score));

	return (
		<Show when={props.score != null || tags().length > 0}>
			<div class="rounded-lg border border-neutral-200/80 bg-white/70 px-3 py-2 text-neutral-600">
				<div class="flex items-center gap-2 text-xs">
					<span
						class={cn("size-2 shrink-0 rounded-full", band().dot)}
						aria-hidden="true"
					/>
					<span class="min-w-0 truncate text-neutral-500">
						{t("spam.title")}
					</span>
					<Show when={props.score != null}>
						<span class="shrink-0 font-semibold tabular-nums text-neutral-900">
							{props.score!.toFixed(2)}
						</span>
					</Show>
					<span
						class={cn(
							"shrink-0 rounded-full px-1.5 py-px font-medium ring-1 ring-inset",
							band().badge,
						)}
					>
						{label()}
					</span>
					<Show when={props.score != null}>
						<div
							class="ml-auto h-1 min-w-10 flex-1 max-w-32 overflow-hidden rounded-full bg-neutral-200/70"
							title={t("settings.spam.threshold")}
						>
							<div
								class={cn("h-full rounded-full", band().bar)}
								style={{ width: `${fill()}%` }}
							/>
						</div>
					</Show>
				</div>

				<Show when={tags().length > 0}>
					<div
						class="mt-1.5 flex flex-wrap gap-1"
						aria-label={t("spam.contributions")}
					>
						<For each={tags()}>{(tag) => <SignalChip signal={tag} />}</For>
					</div>
				</Show>
			</div>
		</Show>
	);
}

/** One detector tag as a chip, coloured by whether it pushed toward junk. */
function SignalChip(props: { signal: SpamSignal }) {
	const chip = () =>
		props.signal.positive
			? "bg-red-50 text-red-700"
			: "bg-emerald-50 text-emerald-700";
	const value = () =>
		`${props.signal.weight >= 0 ? "+" : "−"}${Math.abs(props.signal.weight).toFixed(2)}`;
	return (
		<span
			title={`${props.signal.name} (${props.signal.weight.toFixed(2)})`}
			class={cn(
				"inline-flex items-center gap-1 rounded px-1.5 py-px text-[11px] font-medium",
				chip(),
			)}
		>
			<Dynamic
				component={iconFor(props.signal.name)}
				class="size-2.5 shrink-0 opacity-70"
				aria-hidden="true"
			/>
			<span class="uppercase tracking-tight">
				{props.signal.name.replace(/_/g, " ").toLowerCase()}
			</span>
			<span class="tabular-nums opacity-80">{value()}</span>
		</span>
	);
}
