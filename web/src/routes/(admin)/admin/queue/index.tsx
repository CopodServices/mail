import { useSearchParams } from "@solidjs/router";
import { RotateCcw, XCircle } from "lucide-solid";
import { createEffect, createSignal, For, on, Show } from "solid-js";
import { useAdmin } from "@/components/admin/admin-shell";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import {
	Empty,
	ErrorNotice,
	Loading,
	PageHeader,
	Table,
	Td,
	Th,
} from "@/components/admin/page";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { useFormat, useLanguage } from "@/components/language-provider";
import { Badge, type Tone } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { can } from "@/lib/admin/access";
import { api, errorMessage } from "@/lib/admin/client";
import type { QueueJob, QueueStatus } from "@/lib/admin/types";
import { cn } from "@/lib/utils";

const TABS = ["", "pending", "sending", "failed", "sent"] as const;
type Tab = (typeof TABS)[number];

const STATUS_TONE: Record<QueueStatus, Tone> = {
	pending: "amber",
	sending: "blue",
	sent: "green",
	failed: "red",
};

export default function QueuePage() {
	const { t } = useLanguage();
	const me = useAdmin();
	const canManage = () => can(me, "queue.manage");
	const fmt = useFormat();
	const [params, setParams] = useSearchParams();
	const [search, setSearch] = createSignal("");
	const [applied, setApplied] = createSignal("");
	const [jobs, setJobs] = createSignal<QueueJob[]>([]);
	const [cursor, setCursor] = createSignal<string | null>(null);
	const [total, setTotal] = createSignal<number | undefined>();
	const [loading, setLoading] = createSignal(true);
	const [error, setError] = createSignal<string | null>(null);
	const [cancelling, setCancelling] = createSignal<QueueJob | null>(null);

	// ?status= arrives from the overview cards and follows the tabs.
	const status = (): Tab => {
		const value = typeof params.status === "string" ? params.status : "";
		return (TABS as readonly string[]).includes(value) ? (value as Tab) : "";
	};

	let generation = 0;
	async function load(after: string | null) {
		const current = ++generation;
		setLoading(true);
		try {
			const page = await api.queue.list({
				status: status(),
				q: applied(),
				cursor: after,
			});
			if (current !== generation) return;
			setJobs((rows) => (after ? [...rows, ...page.items] : page.items));
			setCursor(page.nextCursor);
			setTotal(page.total);
			setError(null);
		} catch (err) {
			if (current !== generation) return;
			setError(errorMessage(err, t));
		} finally {
			if (current === generation) setLoading(false);
		}
	}

	createEffect(
		on([status, applied], () => {
			void load(null);
		}),
	);

	async function retry(job: QueueJob) {
		try {
			const updated = await api.queue.retry(job.id);
			setJobs((rows) => rows.map((row) => (row.id === job.id ? updated : row)));
		} catch (err) {
			setError(errorMessage(err, t));
		}
	}

	return (
		<>
			<PageHeader
				title={t("admin.queue.title")}
				description={t("admin.queue.description")}
				actions={
					<Button
						variant="outline"
						onClick={() => void load(null)}
						disabled={loading()}
					>
						{t("admin.common.refresh")}
					</Button>
				}
			/>
			<div class="mb-4 flex flex-wrap items-center gap-3">
				<div class="flex rounded-lg border border-neutral-200 bg-white p-0.5">
					<For each={TABS}>
						{(tab) => (
							<button
								type="button"
								onClick={() => setParams({ status: tab || undefined })}
								class={cn(
									"rounded-md px-3 py-1.5 text-sm font-medium",
									status() === tab
										? "bg-blue-600 text-white"
										: "text-neutral-600 hover:bg-neutral-100",
								)}
							>
								{t(`admin.queue.tab.${tab || "all"}`)}
							</button>
						)}
					</For>
				</div>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						setApplied(search().trim());
					}}
				>
					<Input
						class="w-64"
						placeholder={t("admin.queue.searchPlaceholder")}
						value={search()}
						onInput={(event) => setSearch(event.currentTarget.value)}
					/>
				</form>
				<Show when={typeof total() === "number"}>
					<span class="text-sm text-neutral-500">
						{t("admin.queue.jobs", { count: total() })}
					</span>
				</Show>
			</div>
			<ErrorNotice message={error()} />
			<Card>
				<Show
					when={jobs().length}
					fallback={
						<Show
							when={loading()}
							fallback={<Empty>{t("admin.queue.empty")}</Empty>}
						>
							<Loading />
						</Show>
					}
				>
					<Table>
						<thead>
							<tr>
								<Th>{t("admin.queue.col.message")}</Th>
								<Th>{t("admin.common.status")}</Th>
								<Th>{t("admin.queue.col.attempts")}</Th>
								<Th>{t("admin.queue.col.next")}</Th>
								<Th>{t("admin.queue.col.queued")}</Th>
								<Th class="text-end">{t("admin.common.actions")}</Th>
							</tr>
						</thead>
						<tbody>
							<For each={jobs()}>
								{(job) => (
									<tr>
										<Td class="max-w-md">
											<p class="truncate font-medium text-neutral-900">
												{job.subject || t("admin.queue.noSubject")}
											</p>
											<p class="truncate text-xs text-neutral-500" dir="ltr">
												{job.envelope_from} → {job.recipients.join(", ")}
											</p>
											<Show when={job.last_error}>
												<p
													class="mt-1 line-clamp-2 text-xs text-red-700"
													title={job.last_error ?? undefined}
												>
													{job.last_error}
												</p>
											</Show>
										</Td>
										<Td>
											<Badge tone={STATUS_TONE[job.status]}>
												{t(`admin.queue.status.${job.status}`)}
											</Badge>
											<Show when={job.scheduled}>
												<Badge class="ms-1" tone="blue">
													{t("admin.queue.scheduled")}
												</Badge>
											</Show>
										</Td>
										<Td class="tabular-nums">{job.attempts}</Td>
										<Td class="text-neutral-600">
											{job.status === "pending"
												? fmt.relative(job.next_attempt_at)
												: "—"}
										</Td>
										<Td class="text-neutral-500">
											<span title={fmt.dateTime(job.created_at)}>
												{fmt.relative(job.created_at)}
											</span>
										</Td>
										<Td class="text-end">
											<div class="flex justify-end gap-1">
												<Show
													when={
														canManage() &&
														(job.status === "failed" ||
															job.status === "pending")
													}
												>
													<Button
														variant="outline"
														size="sm"
														onClick={() => void retry(job)}
													>
														<RotateCcw class="h-3.5 w-3.5" />
														{job.status === "failed"
															? t("admin.queue.retry")
															: t("admin.queue.sendNow")}
													</Button>
												</Show>
												<Show when={canManage() && job.status === "pending"}>
													<Button
														variant="ghost"
														size="sm"
														onClick={() => setCancelling(job)}
													>
														<XCircle class="h-3.5 w-3.5 text-red-600" />
														{t("admin.queue.cancel")}
													</Button>
												</Show>
											</div>
										</Td>
									</tr>
								)}
							</For>
						</tbody>
					</Table>
				</Show>
				<Show when={cursor()}>
					{(next) => (
						<div class="border-t border-neutral-100 p-3 text-center">
							<Button
								variant="outline"
								disabled={loading()}
								onClick={() => void load(next())}
							>
								{loading()
									? t("admin.common.loading")
									: t("admin.common.loadMore")}
							</Button>
						</div>
					)}
				</Show>
			</Card>
			<ConfirmDialog
				open={cancelling() !== null}
				onOpenChange={(open) => !open && setCancelling(null)}
				title={t("admin.queue.cancelTitle")}
				description={t("admin.queue.cancelBody")}
				confirmLabel={t("admin.queue.cancelConfirm")}
				onConfirm={async () => {
					const job = cancelling();
					if (!job) return;
					const updated = await api.queue.cancel(job.id);
					setJobs((rows) =>
						rows.map((row) => (row.id === updated.id ? updated : row)),
					);
				}}
			/>
		</>
	);
}
