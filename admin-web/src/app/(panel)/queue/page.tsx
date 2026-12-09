"use client";

import { RotateCcw, XCircle } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
	Empty,
	ErrorNotice,
	Loading,
	PageHeader,
	Table,
	Td,
	Th,
} from "@/components/page";
import { Badge, type Tone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api/client";
import type { QueueJob, QueueStatus } from "@/lib/api/types";
import { formatDateTime, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

const TABS: { value: "" | QueueStatus; label: string }[] = [
	{ value: "", label: "All" },
	{ value: "pending", label: "Waiting" },
	{ value: "sending", label: "Sending" },
	{ value: "failed", label: "Failed" },
	{ value: "sent", label: "Sent" },
];

const STATUS_TONE: Record<QueueStatus, Tone> = {
	pending: "amber",
	sending: "blue",
	sent: "green",
	failed: "red",
};

export default function QueuePage() {
	const [status, setStatus] = useState<"" | QueueStatus>("");
	const [search, setSearch] = useState("");
	const [applied, setApplied] = useState("");
	const [jobs, setJobs] = useState<QueueJob[]>([]);
	const [cursor, setCursor] = useState<string | null>(null);
	const [total, setTotal] = useState<number | undefined>();
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [cancelling, setCancelling] = useState<QueueJob | null>(null);
	const [ready, setReady] = useState(false);

	// ?status= arrives from the overview cards.
	useEffect(() => {
		const fromUrl = new URLSearchParams(window.location.search).get("status");
		if (fromUrl && TABS.some((tab) => tab.value === fromUrl)) {
			setStatus(fromUrl as QueueStatus);
		}
		setReady(true);
	}, []);

	const load = useCallback(
		async (after: string | null) => {
			setLoading(true);
			try {
				const page = await api.queue.list({
					status,
					q: applied,
					cursor: after,
				});
				setJobs((current) =>
					after ? [...current, ...page.items] : page.items,
				);
				setCursor(page.nextCursor);
				setTotal(page.total);
				setError(null);
			} catch (err) {
				setError(err instanceof Error ? err.message : String(err));
			} finally {
				setLoading(false);
			}
		},
		[status, applied],
	);

	useEffect(() => {
		if (ready) void load(null);
	}, [ready, load]);

	function chooseStatus(value: "" | QueueStatus) {
		setStatus(value);
		window.history.replaceState(
			null,
			"",
			value ? `?status=${value}` : window.location.pathname,
		);
	}

	function submitSearch(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setApplied(search.trim());
	}

	async function retry(job: QueueJob) {
		try {
			const updated = await api.queue.retry(job.id);
			setJobs((rows) => rows.map((row) => (row.id === job.id ? updated : row)));
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		}
	}

	return (
		<>
			<PageHeader
				title="Outbound queue"
				description="Mail handed to the relay: what waits, what failed and why. Retry sends a job again now with a fresh attempt budget."
				actions={
					<Button
						variant="outline"
						onClick={() => void load(null)}
						disabled={loading}
					>
						Refresh
					</Button>
				}
			/>
			<div className="mb-4 flex flex-wrap items-center gap-3">
				<div className="flex rounded-lg border border-neutral-200 bg-white p-0.5">
					{TABS.map((tab) => (
						<button
							key={tab.value || "all"}
							type="button"
							onClick={() => chooseStatus(tab.value)}
							className={cn(
								"rounded-md px-3 py-1.5 text-sm font-medium",
								status === tab.value
									? "bg-blue-600 text-white"
									: "text-neutral-600 hover:bg-neutral-100",
							)}
						>
							{tab.label}
						</button>
					))}
				</div>
				<form onSubmit={submitSearch}>
					<Input
						className="w-64"
						placeholder="Search sender, then Enter"
						value={search}
						onChange={(event) => setSearch(event.target.value)}
					/>
				</form>
				{typeof total === "number" ? (
					<span className="text-sm text-neutral-500">
						{total.toLocaleString()} job(s)
					</span>
				) : null}
			</div>
			<ErrorNotice message={error} />
			<Card>
				{loading && !jobs.length ? (
					<Loading />
				) : !jobs.length ? (
					<Empty>Nothing here.</Empty>
				) : (
					<Table>
						<thead>
							<tr>
								<Th>Message</Th>
								<Th>Status</Th>
								<Th>Attempts</Th>
								<Th>Next attempt</Th>
								<Th>Queued</Th>
								<Th className="text-right">Actions</Th>
							</tr>
						</thead>
						<tbody>
							{jobs.map((job) => (
								<tr key={job.id}>
									<Td className="max-w-md">
										<p className="truncate font-medium text-neutral-900">
											{job.subject || "(no subject)"}
										</p>
										<p className="truncate text-xs text-neutral-500">
											{job.envelope_from} → {job.recipients.join(", ")}
										</p>
										{job.last_error ? (
											<p
												className="mt-1 line-clamp-2 text-xs text-red-700"
												title={job.last_error}
											>
												{job.last_error}
											</p>
										) : null}
									</Td>
									<Td>
										<Badge tone={STATUS_TONE[job.status]}>{job.status}</Badge>
										{job.scheduled ? (
											<Badge className="ml-1" tone="blue">
												scheduled
											</Badge>
										) : null}
									</Td>
									<Td className="tabular-nums">{job.attempts}</Td>
									<Td className="text-neutral-600">
										{job.status === "pending"
											? formatRelative(job.next_attempt_at)
											: "—"}
									</Td>
									<Td className="text-neutral-500">
										<span title={formatDateTime(job.created_at)}>
											{formatRelative(job.created_at)}
										</span>
									</Td>
									<Td className="text-right">
										<div className="flex justify-end gap-1">
											{job.status === "failed" || job.status === "pending" ? (
												<Button
													variant="outline"
													size="sm"
													onClick={() => void retry(job)}
												>
													<RotateCcw className="h-3.5 w-3.5" />
													{job.status === "failed" ? "Retry" : "Send now"}
												</Button>
											) : null}
											{job.status === "pending" ? (
												<Button
													variant="ghost"
													size="sm"
													onClick={() => setCancelling(job)}
												>
													<XCircle className="h-3.5 w-3.5 text-red-600" />
													Cancel
												</Button>
											) : null}
										</div>
									</Td>
								</tr>
							))}
						</tbody>
					</Table>
				)}
				{cursor ? (
					<div className="border-t border-neutral-100 p-3 text-center">
						<Button
							variant="outline"
							disabled={loading}
							onClick={() => void load(cursor)}
						>
							{loading ? "Loading…" : "Load more"}
						</Button>
					</div>
				) : null}
			</Card>
			<ConfirmDialog
				open={cancelling !== null}
				onOpenChange={(open) => !open && setCancelling(null)}
				title="Cancel this delivery?"
				description="The message is not sent, and the sender's copy shows it as failed. It can still be retried later."
				confirmLabel="Cancel delivery"
				onConfirm={async () => {
					if (!cancelling) return;
					const updated = await api.queue.cancel(cancelling.id);
					setJobs((rows) =>
						rows.map((row) => (row.id === updated.id ? updated : row)),
					);
				}}
			/>
		</>
	);
}
