"use client";

import { ErrorNotice, Loading, PageHeader } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useResource } from "@/hooks/use-resource";
import { api } from "@/lib/api/client";

function Row({
	label,
	children,
}: {
	label: string;
	children: React.ReactNode;
}) {
	return (
		<div className="flex items-start justify-between gap-4 border-b border-neutral-100 px-5 py-3 text-sm last:border-0">
			<span className="text-neutral-500">{label}</span>
			<span className="text-right font-medium text-neutral-900">
				{children}
			</span>
		</div>
	);
}

function OnOff({ on }: { on: boolean }) {
	return on ? <Badge tone="green">On</Badge> : <Badge>Off</Badge>;
}

const MODE_LABEL = {
	off: "Off",
	log: "Log only (scores, never files as junk)",
	quarantine: "Quarantine (files junk mail as spam)",
} as const;

export default function SpamPage() {
	const { data: spam, error, loading } = useResource(() => api.spam());

	return (
		<>
			<PageHeader
				title="Spam filter"
				description="The filter's effective settings. They come from the mail service's environment and spam config file (see docs/antispam.md), so they are read-only here."
			/>
			<ErrorNotice message={error} />
			{!spam ? (
				loading ? (
					<Loading />
				) : null
			) : (
				<div className="grid gap-6 lg:grid-cols-2">
					<Card>
						<h2 className="border-b border-neutral-100 px-5 py-3 text-sm font-semibold">
							Engine
						</h2>
						<Row label="Mode">
							{MODE_LABEL[spam.mode]}{" "}
							{spam.enabled ? null : (
								<Badge className="ml-1">not running</Badge>
							)}
						</Row>
						<Row label="Junk threshold">{spam.junk_threshold}</Row>
						<Row label="Discard threshold">{spam.discard_threshold || "—"}</Row>
						<Row label="Reject threshold">{spam.reject_threshold || "—"}</Row>
						<Row label="May reject at SMTP">
							<OnOff on={spam.allow_reject} />
						</Row>
						<Row label="Rules">
							{spam.rules} local{spam.rules_url ? " + community ruleset" : ""}
						</Row>
						<Row label="Spam traps">{spam.traps}</Row>
						<Row label="Classifier training">
							after {spam.classifier_min_samples.toLocaleString()} samples
						</Row>
					</Card>
					<Card>
						<h2 className="border-b border-neutral-100 px-5 py-3 text-sm font-semibold">
							Checks
						</h2>
						<Row label="DNS blocklists">
							{spam.dnsbl_zones.length ? spam.dnsbl_zones.join(", ") : "None"}
						</Row>
						<Row label="Greylisting">
							<OnOff on={spam.greylist} />
							{spam.greylist ? (
								<span className="ml-2 text-neutral-500">
									{spam.greylist_delay_secs}s
								</span>
							) : null}
						</Row>
						<Row label="Rate limit">
							<OnOff on={spam.ratelimit} />
							{spam.ratelimit ? (
								<span className="ml-2 text-neutral-500">
									{spam.ratelimit_max} / window
								</span>
							) : null}
						</Row>
						<Row label="Shared state (Redis)">
							<OnOff on={spam.redis} />
						</Row>
						<Row label="ClamAV">
							<OnOff on={spam.clamav} />
						</Row>
						<Row label="Olefy (Office macros)">
							<OnOff on={spam.olefy} />
						</Row>
						<Row label="Tika (attachment text)">
							<OnOff on={spam.tika} />
						</Row>
						<Row label="Pyzor">
							<OnOff on={spam.pyzor} />
						</Row>
					</Card>
				</div>
			)}
		</>
	);
}
