import { A } from "@solidjs/router";
import { Gauge, Plus, Trash2 } from "lucide-solid";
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
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogTitle,
} from "@/components/admin/ui/dialog";
import { Input } from "@/components/admin/ui/input";
import { Label } from "@/components/admin/ui/label";
import { useFormat, useLanguage } from "@/components/language-provider";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { createLoader } from "@/hooks/use-resource";
import { can, canIn } from "@/lib/admin/access";
import { api, errorMessage } from "@/lib/admin/client";
import {
	formatBytes,
	isDomainName,
	parseQuota,
	quotaInput,
} from "@/lib/admin/format";
import type { Domain } from "@/lib/admin/types";

/** The domain's total quota and mailbox cap, set by whoever holds domains.limits. */
function LimitsDialog(props: {
	domain: Domain | null;
	onOpenChange: (open: boolean) => void;
	onSaved: () => Promise<void>;
}) {
	const { t } = useLanguage();
	const [quota, setQuota] = createSignal("");
	const [max, setMax] = createSignal("");
	const [error, setError] = createSignal<string | null>(null);
	const [busy, setBusy] = createSignal(false);

	createEffect(
		on(
			() => props.domain,
			(domain) => {
				if (!domain) return;
				setQuota(quotaInput(domain.quota_bytes));
				setMax(domain.max_mailboxes > 0 ? String(domain.max_mailboxes) : "");
				setError(null);
			},
		),
	);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const domain = props.domain;
		if (!domain) return;
		const quotaBytes = parseQuota(quota());
		const maxCount = max().trim() === "" ? 0 : Number(max());
		if (quotaBytes === null) return setError(t("admin.mailboxes.error.quota"));
		if (!Number.isInteger(maxCount) || maxCount < 0)
			return setError(t("admin.domains.limits.errorMax"));
		setBusy(true);
		setError(null);
		try {
			await api.domains.setLimits(domain.name, {
				quota_bytes: quotaBytes,
				max_mailboxes: maxCount,
			});
			await props.onSaved();
			props.onOpenChange(false);
		} catch (err) {
			setError(errorMessage(err, t));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open={props.domain !== null} onOpenChange={props.onOpenChange}>
			<DialogContent>
				<DialogTitle>
					{t("admin.domains.limits.title", { name: props.domain?.name })}
				</DialogTitle>
				<DialogDescription>
					{t("admin.domains.limits.description", {
						given: formatBytes(props.domain?.allocated_bytes ?? 0),
					})}
				</DialogDescription>
				<form onSubmit={submit} class="mt-4 space-y-4">
					<ErrorNotice message={error()} />
					<div class="space-y-1.5">
						<Label for="domain-quota">{t("admin.domains.limits.quota")}</Label>
						<Input
							id="domain-quota"
							placeholder={t("admin.mailboxes.create.quotaPlaceholder")}
							value={quota()}
							onInput={(event) => setQuota(event.currentTarget.value)}
						/>
					</div>
					<div class="space-y-1.5">
						<Label for="domain-max">{t("admin.domains.limits.max")}</Label>
						<Input
							id="domain-max"
							inputmode="numeric"
							placeholder={t("admin.domains.limits.unlimited")}
							value={max()}
							onInput={(event) => setMax(event.currentTarget.value)}
						/>
					</div>
					<DialogFooter>
						<Button variant="outline" onClick={() => props.onOpenChange(false)}>
							{t("admin.common.cancel")}
						</Button>
						<Button type="submit" disabled={busy()}>
							{busy() ? t("admin.common.saving") : t("admin.common.save")}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

export default function DomainsPage() {
	const { t } = useLanguage();
	const fmt = useFormat();
	const me = useAdmin();
	const canCreate = () => can(me, "domains.create");
	const canChange = (domain: Domain) =>
		canIn(me, "domains.update", domain.name) ||
		canIn(me, "domains.delete", domain.name);
	const canLimit = () => can(me, "domains.limits");
	const showActions = () =>
		canLimit() || (domains.data() ?? []).some(canChange);
	const domains = createLoader(() => api.domains.list());
	const [name, setName] = createSignal("");
	const [busy, setBusy] = createSignal(false);
	const [actionError, setActionError] = createSignal<string | null>(null);
	const [toggling, setToggling] = createSignal<Domain | null>(null);
	const [deleting, setDeleting] = createSignal<Domain | null>(null);
	const [limiting, setLimiting] = createSignal<Domain | null>(null);

	async function create(event: SubmitEvent) {
		event.preventDefault();
		const value = name().trim().toLowerCase();
		if (!isDomainName(value)) {
			setActionError(t("admin.domains.invalid"));
			return;
		}
		setBusy(true);
		setActionError(null);
		try {
			await api.domains.create(value);
			setName("");
			await domains.reload();
		} catch (err) {
			setActionError(errorMessage(err, t));
		} finally {
			setBusy(false);
		}
	}

	return (
		<>
			<PageHeader
				title={t("admin.domains.title")}
				description={t("admin.domains.description")}
			/>
			<Show when={canCreate()}>
				<Card class="mb-6 p-4">
					<form onSubmit={create} class="flex flex-wrap items-center gap-2">
						<Input
							placeholder={t("admin.domains.placeholder")}
							value={name()}
							onInput={(event) => setName(event.currentTarget.value)}
							class="max-w-xs"
							aria-label={t("admin.domains.newLabel")}
						/>
						<Button type="submit" disabled={busy() || !name().trim()}>
							<Plus class="h-4 w-4" />
							{t("admin.domains.add")}
						</Button>
					</form>
					<p class="mt-2 text-xs text-neutral-500">
						{t("admin.domains.dnsHint")}
					</p>
				</Card>
			</Show>
			<ErrorNotice message={actionError() ?? domains.error()} />
			<Card>
				<Show
					when={domains.data()}
					fallback={
						<Show when={domains.loading()}>
							<Loading />
						</Show>
					}
				>
					{(rows) => (
						<Show
							when={rows().length}
							fallback={<Empty>{t("admin.domains.empty")}</Empty>}
						>
							<Table>
								<thead>
									<tr>
										<Th>{t("admin.domains.col.domain")}</Th>
										<Th>{t("admin.common.status")}</Th>
										<Th>{t("admin.domains.col.mailboxes")}</Th>
										<Th>{t("admin.domains.col.quota")}</Th>
										<Th>{t("admin.domains.col.added")}</Th>
										<Show when={showActions()}>
											<Th class="text-end">{t("admin.common.actions")}</Th>
										</Show>
									</tr>
								</thead>
								<tbody>
									<For each={rows()}>
										{(domain) => (
											<tr>
												<Td class="font-medium text-neutral-900">
													{domain.name}
												</Td>
												<Td>
													<Show
														when={domain.active}
														fallback={
															<Badge tone="red">
																{t("admin.common.disabled")}
															</Badge>
														}
													>
														<Badge tone="green">
															{t("admin.common.active")}
														</Badge>
													</Show>
												</Td>
												<Td>
													<A
														class="text-blue-700 hover:underline"
														href={`/admin/mailboxes?domain=${encodeURIComponent(domain.name)}`}
													>
														{domain.mailbox_count}
													</A>
													{domain.max_mailboxes > 0
														? ` / ${domain.max_mailboxes}`
														: ""}
												</Td>
												<Td class="text-neutral-600">
													{formatBytes(domain.allocated_bytes)}
													{domain.quota_bytes > 0
														? ` / ${formatBytes(domain.quota_bytes)}`
														: ` / ${t("admin.domains.limits.unlimited")}`}
													<span class="block text-xs text-neutral-400">
														{t("admin.domains.usedHint", {
															used: formatBytes(domain.used_bytes),
														})}
													</span>
												</Td>
												<Td class="text-neutral-500">
													{fmt.dateTime(domain.created_at)}
												</Td>
												<Show when={showActions()}>
													<Td class="text-end">
														<div class="flex justify-end gap-1">
															<Show when={canLimit()}>
																<Button
																	variant="ghost"
																	size="icon"
																	aria-label={t("admin.domains.limits.title", {
																		name: domain.name,
																	})}
																	onClick={() => setLimiting(domain)}
																>
																	<Gauge class="h-4 w-4" />
																</Button>
															</Show>
															<Show
																when={canIn(me, "domains.update", domain.name)}
															>
																<Button
																	variant="outline"
																	size="sm"
																	onClick={() => setToggling(domain)}
																>
																	{domain.active
																		? t("admin.common.disable")
																		: t("admin.common.enable")}
																</Button>
															</Show>
															<Show
																when={canIn(me, "domains.delete", domain.name)}
															>
																<Button
																	variant="ghost"
																	size="icon"
																	aria-label={t("admin.domains.deleteLabel", {
																		name: domain.name,
																	})}
																	onClick={() => setDeleting(domain)}
																>
																	<Trash2 class="h-4 w-4 text-red-600" />
																</Button>
															</Show>
														</div>
													</Td>
												</Show>
											</tr>
										)}
									</For>
								</tbody>
							</Table>
						</Show>
					)}
				</Show>
			</Card>

			<LimitsDialog
				domain={limiting()}
				onOpenChange={(open) => !open && setLimiting(null)}
				onSaved={domains.reload}
			/>
			<ConfirmDialog
				open={toggling() !== null}
				onOpenChange={(open) => !open && setToggling(null)}
				title={
					toggling()?.active
						? t("admin.domains.disableTitle", { name: toggling()?.name })
						: t("admin.domains.enableTitle", { name: toggling()?.name })
				}
				description={
					toggling()?.active
						? t("admin.domains.disableBody")
						: t("admin.domains.enableBody")
				}
				confirmLabel={
					toggling()?.active
						? t("admin.common.disable")
						: t("admin.common.enable")
				}
				destructive={Boolean(toggling()?.active)}
				onConfirm={async () => {
					const domain = toggling();
					if (!domain) return;
					await api.domains.setActive(domain.name, !domain.active);
					await domains.reload();
				}}
			/>
			<ConfirmDialog
				open={deleting() !== null}
				onOpenChange={(open) => !open && setDeleting(null)}
				title={t("admin.domains.deleteTitle", { name: deleting()?.name })}
				description={t("admin.domains.deleteBody", {
					count: deleting()?.mailbox_count ?? 0,
				})}
				confirmLabel={t("admin.domains.deleteConfirm")}
				confirmText={deleting()?.name}
				onConfirm={async () => {
					const domain = deleting();
					if (!domain) return;
					await api.domains.remove(domain.name);
					await domains.reload();
				}}
			/>
		</>
	);
}
