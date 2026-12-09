import { Copy, Plus, Trash2 } from "lucide-solid";
import { createEffect, createSignal, For, on, Show } from "solid-js";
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
import {
	parseDomains,
	ScopeFields,
	ScopeText,
} from "@/components/admin/scope-fields";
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
import { api, errorMessage } from "@/lib/admin/client";
import type { ApiKey, Role } from "@/lib/admin/types";

const selectClass =
	"flex h-9 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20";

function CreateKeyDialog(props: {
	open: boolean;
	roles: Role[];
	onOpenChange: (open: boolean) => void;
	onCreated: () => Promise<void>;
}) {
	const { t } = useLanguage();
	const [name, setName] = createSignal("");
	const [roleId, setRoleId] = createSignal("");
	const [all, setAll] = createSignal(false);
	const [domains, setDomains] = createSignal("");
	const [token, setToken] = createSignal<string | null>(null);
	const [error, setError] = createSignal<string | null>(null);
	const [busy, setBusy] = createSignal(false);

	createEffect(
		on(
			() => props.open,
			(open) => {
				if (!open) return;
				setName("");
				setRoleId(props.roles[0]?.id ?? "");
				setAll(false);
				setDomains("");
				setToken(null);
				setError(null);
			},
		),
	);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const list = parseDomains(domains());
		if (!name().trim() || !roleId())
			return setError(t("admin.apiKeys.error.required"));
		if (!all() && list.length === 0)
			return setError(t("admin.admins.error.domains"));
		setBusy(true);
		setError(null);
		try {
			const created = await api.apiKeys.create({
				name: name().trim(),
				role_id: roleId(),
				all_domains: all(),
				domains: all() ? [] : list,
			});
			setToken(created.token);
			await props.onCreated();
		} catch (err) {
			setError(errorMessage(err, t));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open={props.open} onOpenChange={props.onOpenChange}>
			<DialogContent>
				<DialogTitle>{t("admin.apiKeys.new")}</DialogTitle>
				<Show
					when={token()}
					fallback={
						<>
							<DialogDescription>
								{t("admin.apiKeys.dialogHint")}
							</DialogDescription>
							<form onSubmit={submit} class="mt-4 space-y-4">
								<ErrorNotice message={error()} />
								<div class="space-y-1.5">
									<Label for="key-name">{t("admin.apiKeys.col.name")}</Label>
									<Input
										id="key-name"
										value={name()}
										onInput={(event) => setName(event.currentTarget.value)}
									/>
								</div>
								<div class="space-y-1.5">
									<Label for="key-role">{t("admin.apiKeys.col.role")}</Label>
									<select
										id="key-role"
										class={selectClass}
										value={roleId()}
										onChange={(event) => setRoleId(event.currentTarget.value)}
									>
										<For each={props.roles}>
											{(role) => (
												<option value={role.id} selected={role.id === roleId()}>
													{role.name}
												</option>
											)}
										</For>
									</select>
								</div>
								<ScopeFields
									idPrefix="key"
									permission="apikeys.manage"
									all={all()}
									onAll={setAll}
									domains={domains()}
									onDomains={setDomains}
								/>
								<DialogFooter>
									<Button
										variant="outline"
										onClick={() => props.onOpenChange(false)}
									>
										{t("admin.common.cancel")}
									</Button>
									<Button type="submit" disabled={busy()}>
										{t("admin.apiKeys.create")}
									</Button>
								</DialogFooter>
							</form>
						</>
					}
				>
					{(value) => (
						<div class="mt-4 space-y-3">
							<p class="text-sm text-neutral-600">
								{t("admin.apiKeys.shownOnce")}
							</p>
							<div class="flex gap-2">
								<Input readOnly class="font-mono" value={value()} />
								<Button
									variant="outline"
									onClick={() => void navigator.clipboard?.writeText(value())}
								>
									<Copy class="h-4 w-4" />
									{t("admin.apiKeys.copy")}
								</Button>
							</div>
							<DialogFooter>
								<Button onClick={() => props.onOpenChange(false)}>
									{t("admin.apiKeys.done")}
								</Button>
							</DialogFooter>
						</div>
					)}
				</Show>
			</DialogContent>
		</Dialog>
	);
}

export default function ApiKeysPage() {
	const { t } = useLanguage();
	const fmt = useFormat();
	const keys = createLoader(() => api.apiKeys.list());
	const roles = createLoader(() => api.roles.list());
	const [creating, setCreating] = createSignal(false);
	const [revoking, setRevoking] = createSignal<ApiKey | null>(null);

	return (
		<>
			<PageHeader
				title={t("admin.apiKeys.title")}
				description={t("admin.apiKeys.description")}
				actions={
					<Button
						onClick={() => setCreating(true)}
						disabled={!roles.data()?.length}
					>
						<Plus class="h-4 w-4" />
						{t("admin.apiKeys.new")}
					</Button>
				}
			/>
			<ErrorNotice message={keys.error() ?? roles.error()} />
			<Card>
				<Show
					when={keys.data()}
					fallback={
						<Show when={keys.loading()}>
							<Loading />
						</Show>
					}
				>
					{(rows) => (
						<Show
							when={rows().length}
							fallback={<Empty>{t("admin.apiKeys.empty")}</Empty>}
						>
							<Table>
								<thead>
									<tr>
										<Th>{t("admin.apiKeys.col.name")}</Th>
										<Th>{t("admin.apiKeys.col.key")}</Th>
										<Th>{t("admin.apiKeys.col.role")}</Th>
										<Th>{t("admin.admins.col.domains")}</Th>
										<Th>{t("admin.apiKeys.col.lastUsed")}</Th>
										<Th class="text-end">{t("admin.common.actions")}</Th>
									</tr>
								</thead>
								<tbody>
									<For each={rows()}>
										{(key) => (
											<tr classList={{ "opacity-50": key.revoked_at !== null }}>
												<Td class="font-medium text-neutral-900">{key.name}</Td>
												<Td class="font-mono text-xs">{key.prefix}…</Td>
												<Td>{key.role_name}</Td>
												<Td class="text-neutral-600">
													<ScopeText
														all={key.all_domains}
														domains={key.domains}
													/>
												</Td>
												<Td class="text-neutral-500">
													{key.last_used_at
														? fmt.relative(key.last_used_at)
														: t("admin.apiKeys.never")}
												</Td>
												<Td class="text-end">
													<Show
														when={key.revoked_at === null}
														fallback={
															<Badge tone="red">
																{t("admin.apiKeys.revoked")}
															</Badge>
														}
													>
														<Button
															variant="ghost"
															size="icon"
															aria-label={t("admin.apiKeys.revokeLabel", {
																name: key.name,
															})}
															onClick={() => setRevoking(key)}
														>
															<Trash2 class="h-4 w-4 text-red-600" />
														</Button>
													</Show>
												</Td>
											</tr>
										)}
									</For>
								</tbody>
							</Table>
						</Show>
					)}
				</Show>
			</Card>
			<CreateKeyDialog
				open={creating()}
				roles={roles.data() ?? []}
				onOpenChange={setCreating}
				onCreated={keys.reload}
			/>
			<ConfirmDialog
				open={revoking() !== null}
				onOpenChange={(open) => !open && setRevoking(null)}
				title={t("admin.apiKeys.revokeTitle", { name: revoking()?.name })}
				description={t("admin.apiKeys.revokeBody")}
				confirmLabel={t("admin.apiKeys.revokeConfirm")}
				destructive
				onConfirm={async () => {
					const key = revoking();
					if (!key) return;
					await api.apiKeys.revoke(key.id);
					await keys.reload();
				}}
			/>
		</>
	);
}
