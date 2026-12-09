import { type JSX, Show } from "solid-js";
import { ErrorNotice, Loading, PageHeader } from "@/components/admin/page";
import { useLanguage } from "@/components/language-provider";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { createLoader } from "@/hooks/use-resource";
import { api } from "@/lib/admin/client";

function Row(props: { label: string; children: JSX.Element }) {
	return (
		<div class="flex items-start justify-between gap-4 border-b border-neutral-100 px-5 py-3 text-sm last:border-0">
			<span class="text-neutral-500">{props.label}</span>
			<span class="text-end font-medium text-neutral-900">
				{props.children}
			</span>
		</div>
	);
}

function OnOff(props: { on: boolean }) {
	const { t } = useLanguage();
	return (
		<Show when={props.on} fallback={<Badge>{t("admin.common.off")}</Badge>}>
			<Badge tone="green">{t("admin.common.on")}</Badge>
		</Show>
	);
}

export default function SpamPage() {
	const { t, locale } = useLanguage();
	const spam = createLoader(() => api.spam());
	const num = (value: number) => value.toLocaleString(locale());

	return (
		<>
			<PageHeader
				title={t("admin.spam.title")}
				description={t("admin.spam.description")}
			/>
			<ErrorNotice message={spam.error()} />
			<Show
				when={spam.data()}
				fallback={
					<Show when={spam.loading()}>
						<Loading />
					</Show>
				}
			>
				{(s) => (
					<div class="grid gap-6 lg:grid-cols-2">
						<Card>
							<h2 class="border-b border-neutral-100 px-5 py-3 text-sm font-semibold">
								{t("admin.spam.engine")}
							</h2>
							<Row label={t("admin.spam.mode")}>
								{t(`admin.spam.mode.${s().mode}`)}{" "}
								<Show when={!s().enabled}>
									<Badge class="ms-1">{t("admin.spam.notRunning")}</Badge>
								</Show>
							</Row>
							<Row label={t("admin.spam.junkThreshold")}>
								{s().junk_threshold}
							</Row>
							<Row label={t("admin.spam.discardThreshold")}>
								{s().discard_threshold || "—"}
							</Row>
							<Row label={t("admin.spam.rejectThreshold")}>
								{s().reject_threshold || "—"}
							</Row>
							<Row label={t("admin.spam.allowReject")}>
								<OnOff on={s().allow_reject} />
							</Row>
							<Row label={t("admin.spam.rules")}>
								{s().rules_url
									? t("admin.spam.rulesCommunity", { count: s().rules })
									: t("admin.spam.rulesLocal", { count: s().rules })}
							</Row>
							<Row label={t("admin.spam.traps")}>{s().traps}</Row>
							<Row label={t("admin.spam.training")}>
								{t("admin.spam.trainingAfter", {
									count: num(s().classifier_min_samples),
								})}
							</Row>
						</Card>
						<Card>
							<h2 class="border-b border-neutral-100 px-5 py-3 text-sm font-semibold">
								{t("admin.spam.checks")}
							</h2>
							<Row label={t("admin.spam.dnsbl")}>
								{s().dnsbl_zones.length
									? s().dnsbl_zones.join(", ")
									: t("admin.common.none")}
							</Row>
							<Row label={t("admin.spam.greylist")}>
								<OnOff on={s().greylist} />
								<Show when={s().greylist}>
									<span class="ms-2 text-neutral-500">
										{s().greylist_delay_secs}s
									</span>
								</Show>
							</Row>
							<Row label={t("admin.spam.ratelimit")}>
								<OnOff on={s().ratelimit} />
								<Show when={s().ratelimit}>
									<span class="ms-2 text-neutral-500">
										{t("admin.spam.ratelimitWindow", {
											count: s().ratelimit_max,
										})}
									</span>
								</Show>
							</Row>
							<Row label={t("admin.spam.redis")}>
								<OnOff on={s().redis} />
							</Row>
							<Row label={t("admin.spam.clamav")}>
								<OnOff on={s().clamav} />
							</Row>
							<Row label={t("admin.spam.olefy")}>
								<OnOff on={s().olefy} />
							</Row>
							<Row label={t("admin.spam.tika")}>
								<OnOff on={s().tika} />
							</Row>
							<Row label={t("admin.spam.pyzor")}>
								<OnOff on={s().pyzor} />
							</Row>
						</Card>
					</div>
				)}
			</Show>
		</>
	);
}
