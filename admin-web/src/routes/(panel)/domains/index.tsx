import { A } from "@solidjs/router";
import { Plus, Trash2 } from "lucide-solid";
import { createSignal, For, Show } from "solid-js";
import { useAdmin } from "@/components/admin-shell";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useFormat, useLanguage } from "@/components/language-provider";
import {
	Empty,
	ErrorNotice,
	Loading,
	PageHeader,
	Table,
	Td,
	Th,
} from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { createLoader } from "@/hooks/use-resource";
import { api, errorMessage } from "@/lib/api/client";
import type { Domain } from "@/lib/api/types";
import { isDomainName } from "@/lib/format";

export default function DomainsPage() {
	const { t } = useLanguage();
	const fmt = useFormat();
	const me = useAdmin();
	const master = () => me.role === "master";
	const domains = createLoader(() => api.domains.list());
	const [name, setName] = createSignal("");
	const [busy, setBusy] = createSignal(false);
	const [actionError, setActionError] = createSignal<string | null>(null);
	const [toggling, setToggling] = createSignal<Domain | null>(null);
	const [deleting, setDeleting] = createSignal<Domain | null>(null);

	async function create(event: SubmitEvent) {
		event.preventDefault();
		const value = name().trim().toLowerCase();
		if (!isDomainName(value)) {
			setActionError(t("domains.invalid"));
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
				title={t("domains.title")}
				description={t("domains.description")}
			/>
			<Show when={master()}>
				<Card class="mb-6 p-4">
					<form onSubmit={create} class="flex flex-wrap items-center gap-2">
						<Input
							placeholder={t("domains.placeholder")}
							value={name()}
							onInput={(event) => setName(event.currentTarget.value)}
							class="max-w-xs"
							aria-label={t("domains.newLabel")}
						/>
						<Button type="submit" disabled={busy() || !name().trim()}>
							<Plus class="h-4 w-4" />
							{t("domains.add")}
						</Button>
					</form>
					<p class="mt-2 text-xs text-neutral-500">{t("domains.dnsHint")}</p>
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
							fallback={<Empty>{t("domains.empty")}</Empty>}
						>
							<Table>
								<thead>
									<tr>
										<Th>{t("domains.col.domain")}</Th>
										<Th>{t("common.status")}</Th>
										<Th>{t("domains.col.mailboxes")}</Th>
										<Th>{t("domains.col.added")}</Th>
										<Show when={master()}>
											<Th class="text-end">{t("common.actions")}</Th>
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
															<Badge tone="red">{t("common.disabled")}</Badge>
														}
													>
														<Badge tone="green">{t("common.active")}</Badge>
													</Show>
												</Td>
												<Td>
													<A
														class="text-blue-700 hover:underline"
														href={`/mailboxes?domain=${encodeURIComponent(domain.name)}`}
													>
														{domain.mailbox_count}
													</A>
												</Td>
												<Td class="text-neutral-500">
													{fmt.dateTime(domain.created_at)}
												</Td>
												<Show when={master()}>
													<Td class="text-end">
														<div class="flex justify-end gap-1">
															<Button
																variant="outline"
																size="sm"
																onClick={() => setToggling(domain)}
															>
																{domain.active
																	? t("common.disable")
																	: t("common.enable")}
															</Button>
															<Button
																variant="ghost"
																size="icon"
																aria-label={t("domains.deleteLabel", {
																	name: domain.name,
																})}
																onClick={() => setDeleting(domain)}
															>
																<Trash2 class="h-4 w-4 text-red-600" />
															</Button>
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

			<ConfirmDialog
				open={toggling() !== null}
				onOpenChange={(open) => !open && setToggling(null)}
				title={
					toggling()?.active
						? t("domains.disableTitle", { name: toggling()?.name })
						: t("domains.enableTitle", { name: toggling()?.name })
				}
				description={
					toggling()?.active
						? t("domains.disableBody")
						: t("domains.enableBody")
				}
				confirmLabel={
					toggling()?.active ? t("common.disable") : t("common.enable")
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
				title={t("domains.deleteTitle", { name: deleting()?.name })}
				description={t("domains.deleteBody", {
					count: deleting()?.mailbox_count ?? 0,
				})}
				confirmLabel={t("domains.deleteConfirm")}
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
