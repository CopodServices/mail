import { A } from "@solidjs/router";
import { type JSX, Show } from "solid-js";
import { useAdmin } from "@/components/admin/admin-shell";
import { ErrorNotice, Loading, PageHeader } from "@/components/admin/page";
import { Button } from "@/components/admin/ui/button";
import { useFormat, useLanguage } from "@/components/language-provider";
import { Card } from "@/components/ui/card";
import { createLoader } from "@/hooks/use-resource";
import { can } from "@/lib/admin/access";
import { api } from "@/lib/admin/client";
import { formatBytes } from "@/lib/admin/format";
import { cn } from "@/lib/utils";

function Stat(props: {
	label: string;
	value: string;
	hint?: string;
	href?: string;
	tone?: "red" | "amber";
}) {
	const body = (): JSX.Element => (
		<Card
			class={cn(
				"h-full p-5 transition-colors",
				props.href && "hover:border-blue-300",
				props.tone === "red" && "border-red-200 bg-red-50/40",
				props.tone === "amber" && "border-amber-200 bg-amber-50/40",
			)}
		>
			<p class="text-sm text-neutral-500">{props.label}</p>
			<p class="mt-2 text-2xl font-semibold tabular-nums text-neutral-900">
				{props.value}
			</p>
			<Show when={props.hint}>
				<p class="mt-1 text-xs text-neutral-500">{props.hint}</p>
			</Show>
		</Card>
	);
	return (
		<Show when={props.href} fallback={body()}>
			{(href) => <A href={href()}>{body()}</A>}
		</Show>
	);
}

export default function OverviewPage() {
	const { t } = useLanguage();
	const fmt = useFormat();
	const me = useAdmin();
	// A card links only to a page the caller may open.
	const link = (permission: string, path: string) =>
		can(me, permission) ? path : undefined;
	const stats = createLoader(() => api.stats());
	return (
		<>
			<PageHeader
				title={t("admin.overview.title")}
				description={t("admin.overview.description")}
				actions={
					<Button
						variant="outline"
						onClick={() => void stats.reload()}
						disabled={stats.loading()}
					>
						{t("admin.common.refresh")}
					</Button>
				}
			/>
			<ErrorNotice message={stats.error()} />
			<Show
				when={stats.data()}
				fallback={
					<Show when={stats.loading()}>
						<Loading />
					</Show>
				}
			>
				{(s) => (
					<div class="space-y-8">
						<section class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
							<Stat
								label={t("admin.overview.domains")}
								value={fmt.number(s().domains)}
								hint={t("admin.overview.activeCount", {
									count: fmt.number(s().active_domains),
								})}
								href={link("domains.read", "/admin/domains")}
							/>
							<Stat
								label={t("admin.overview.mailboxes")}
								value={fmt.number(s().mailboxes)}
								hint={t("admin.overview.activeCount", {
									count: fmt.number(s().active_mailboxes),
								})}
								href={link("mailboxes.read", "/admin/mailboxes")}
							/>
							<Stat
								label={t("admin.overview.storage")}
								value={formatBytes(s().storage_bytes)}
							/>
							<Stat
								label={t("admin.overview.messages")}
								value={fmt.number(s().messages)}
								hint={t("admin.overview.quarantinedCount", {
									count: fmt.number(s().quarantined),
								})}
							/>
						</section>

						<section>
							<h2 class="mb-3 text-sm font-semibold text-neutral-700">
								{t("admin.overview.traffic")}
							</h2>
							<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
								<Stat
									label={t("admin.overview.received24h")}
									value={fmt.number(s().received_24h)}
									hint={t("admin.overview.in7Days", {
										count: fmt.number(s().received_7d),
									})}
								/>
								<Stat
									label={t("admin.overview.delivered24h")}
									value={fmt.number(s().delivered_24h)}
									hint={t("admin.overview.in7Days", {
										count: fmt.number(s().delivered_7d),
									})}
								/>
								<Stat
									label={t("admin.overview.failed24h")}
									value={fmt.number(s().failed_24h)}
									href={link("queue.read", "/admin/queue?status=failed")}
									tone={s().failed_24h > 0 ? "red" : undefined}
								/>
								<Stat
									label={t("admin.overview.quarantined")}
									value={fmt.number(s().quarantined)}
									href={link("spam.read", "/admin/spam")}
									tone={s().quarantined > 0 ? "amber" : undefined}
								/>
							</div>
						</section>

						<section>
							<h2 class="mb-3 text-sm font-semibold text-neutral-700">
								{t("admin.overview.queue")}
							</h2>
							<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
								<Stat
									label={t("admin.overview.queueWaiting")}
									value={fmt.number(s().queue.pending)}
									href={link("queue.read", "/admin/queue?status=pending")}
								/>
								<Stat
									label={t("admin.overview.queueSending")}
									value={fmt.number(s().queue.sending)}
									href={link("queue.read", "/admin/queue?status=sending")}
								/>
								<Stat
									label={t("admin.overview.queueFailed")}
									value={fmt.number(s().queue.failed)}
									href={link("queue.read", "/admin/queue?status=failed")}
									tone={s().queue.failed > 0 ? "red" : undefined}
								/>
								<Stat
									label={t("admin.overview.queueSent")}
									value={fmt.number(s().queue.sent)}
									href={link("queue.read", "/admin/queue?status=sent")}
								/>
							</div>
						</section>
					</div>
				)}
			</Show>
		</>
	);
}
