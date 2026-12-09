"use client";

import Link from "next/link";
import { ErrorNotice, Loading, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useResource } from "@/hooks/use-resource";
import { api } from "@/lib/api/client";
import { formatBytes, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

function Stat({
	label,
	value,
	hint,
	href,
	tone,
}: {
	label: string;
	value: string;
	hint?: string;
	href?: string;
	tone?: "red" | "amber";
}) {
	const body = (
		<Card
			className={cn(
				"h-full p-5 transition-colors",
				href && "hover:border-blue-300",
				tone === "red" && "border-red-200 bg-red-50/40",
				tone === "amber" && "border-amber-200 bg-amber-50/40",
			)}
		>
			<p className="text-sm text-neutral-500">{label}</p>
			<p className="mt-2 text-2xl font-semibold tabular-nums text-neutral-900">
				{value}
			</p>
			{hint ? <p className="mt-1 text-xs text-neutral-500">{hint}</p> : null}
		</Card>
	);
	return href ? <Link href={href}>{body}</Link> : body;
}

export default function OverviewPage() {
	const {
		data: stats,
		error,
		loading,
		reload,
	} = useResource(() => api.stats());

	return (
		<>
			<PageHeader
				title="Overview"
				description="The state of this mail server at a glance."
				actions={
					<Button
						variant="outline"
						onClick={() => void reload()}
						disabled={loading}
					>
						Refresh
					</Button>
				}
			/>
			<ErrorNotice message={error} />
			{!stats ? (
				loading ? (
					<Loading />
				) : null
			) : (
				<div className="space-y-8">
					<section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
						<Stat
							label="Domains"
							value={formatNumber(stats.domains)}
							hint={`${formatNumber(stats.active_domains)} active`}
							href="/domains/"
						/>
						<Stat
							label="Mailboxes"
							value={formatNumber(stats.mailboxes)}
							hint={`${formatNumber(stats.active_mailboxes)} active`}
							href="/mailboxes/"
						/>
						<Stat
							label="Storage used"
							value={formatBytes(stats.storage_bytes)}
						/>
						<Stat
							label="Stored messages"
							value={formatNumber(stats.messages)}
							hint={`${formatNumber(stats.quarantined)} quarantined`}
						/>
					</section>

					<section>
						<h2 className="mb-3 text-sm font-semibold text-neutral-700">
							Traffic
						</h2>
						<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
							<Stat
								label="Received, 24 h"
								value={formatNumber(stats.received_24h)}
								hint={`${formatNumber(stats.received_7d)} in 7 days`}
							/>
							<Stat
								label="Delivered, 24 h"
								value={formatNumber(stats.delivered_24h)}
								hint={`${formatNumber(stats.delivered_7d)} in 7 days`}
							/>
							<Stat
								label="Failed, 24 h"
								value={formatNumber(stats.failed_24h)}
								href="/queue/?status=failed"
								tone={stats.failed_24h > 0 ? "red" : undefined}
							/>
							<Stat
								label="Quarantined"
								value={formatNumber(stats.quarantined)}
								href="/spam/"
								tone={stats.quarantined > 0 ? "amber" : undefined}
							/>
						</div>
					</section>

					<section>
						<h2 className="mb-3 text-sm font-semibold text-neutral-700">
							Outbound queue
						</h2>
						<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
							<Stat
								label="Waiting"
								value={formatNumber(stats.queue.pending)}
								href="/queue/?status=pending"
							/>
							<Stat
								label="Sending now"
								value={formatNumber(stats.queue.sending)}
								href="/queue/?status=sending"
							/>
							<Stat
								label="Failed"
								value={formatNumber(stats.queue.failed)}
								href="/queue/?status=failed"
								tone={stats.queue.failed > 0 ? "red" : undefined}
							/>
							<Stat
								label="Sent"
								value={formatNumber(stats.queue.sent)}
								href="/queue/?status=sent"
							/>
						</div>
					</section>
				</div>
			)}
		</>
	);
}
