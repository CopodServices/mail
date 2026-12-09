import { Plus, Trash2 } from "lucide-solid";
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
import { useLanguage } from "@/components/language-provider";
import { Card } from "@/components/ui/card";
import { createLoader } from "@/hooks/use-resource";
import { api, errorMessage } from "@/lib/admin/client";
import type { Grant, Role } from "@/lib/admin/types";

const selectClass =
	"flex h-9 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20";

function GrantDialog(props: {
	open: boolean;
	roles: Role[];
	onOpenChange: (open: boolean) => void;
	onSaved: () => Promise<void>;
}) {
	const { t } = useLanguage();
	const [address, setAddress] = createSignal("");
	const [roleId, setRoleId] = createSignal("");
	const [all, setAll] = createSignal(false);
	const [domains, setDomains] = createSignal("");
	const [error, setError] = createSignal<string | null>(null);
	const [busy, setBusy] = createSignal(false);

	createEffect(
		on(
			() => props.open,
			(open) => {
				if (!open) return;
				setAddress("");
				setRoleId(props.roles[0]?.id ?? "");
				setAll(false);
				setDomains("");
				setError(null);
			},
		),
	);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const list = parseDomains(domains());
		if (!address().trim() || !roleId())
			return setError(t("admin.admins.error.required"));
		if (!all() && list.length === 0)
			return setError(t("admin.admins.error.domains"));
		setBusy(true);
		setError(null);
		try {
			await api.grants.create({
				address: address().trim().toLowerCase(),
				role_id: roleId(),
				all_domains: all(),
				domains: all() ? [] : list,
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
		<Dialog open={props.open} onOpenChange={props.onOpenChange}>
			<DialogContent>
				<DialogTitle>{t("admin.admins.grant.title")}</DialogTitle>
				<DialogDescription>
					{t("admin.admins.grant.description")}
				</DialogDescription>
				<form onSubmit={submit} class="mt-4 space-y-4">
					<ErrorNotice message={error()} />
					<div class="space-y-1.5">
						<Label for="grant-address">{t("admin.admins.col.mailbox")}</Label>
						<Input
							id="grant-address"
							type="email"
							autocapitalize="none"
							spellcheck={false}
							placeholder="name@example.com"
							value={address()}
							onInput={(event) => setAddress(event.currentTarget.value)}
						/>
					</div>
					<div class="space-y-1.5">
						<Label for="grant-role">{t("admin.admins.col.role")}</Label>
						<select
							id="grant-role"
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
						idPrefix="grant"
						permission="admins.manage"
						all={all()}
						onAll={setAll}
						domains={domains()}
						onDomains={setDomains}
					/>
					<DialogFooter>
						<Button variant="outline" onClick={() => props.onOpenChange(false)}>
							{t("admin.common.cancel")}
						</Button>
						<Button type="submit" disabled={busy()}>
							{t("admin.admins.grant.submit")}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

export default function AdminsPage() {
	const { t } = useLanguage();
	const grants = createLoader(() => api.grants.list());
	const roles = createLoader(() => api.roles.list());
	const [granting, setGranting] = createSignal(false);
	const [revoking, setRevoking] = createSignal<Grant | null>(null);

	return (
		<>
			<PageHeader
				title={t("admin.admins.title")}
				description={t("admin.admins.description")}
				actions={
					<Button
						onClick={() => setGranting(true)}
						disabled={!roles.data()?.length}
					>
						<Plus class="h-4 w-4" />
						{t("admin.admins.grant.new")}
					</Button>
				}
			/>
			<ErrorNotice message={grants.error() ?? roles.error()} />
			<Card>
				<Show
					when={grants.data()}
					fallback={
						<Show when={grants.loading()}>
							<Loading />
						</Show>
					}
				>
					{(rows) => (
						<Show
							when={rows().length}
							fallback={<Empty>{t("admin.admins.empty")}</Empty>}
						>
							<Table>
								<thead>
									<tr>
										<Th>{t("admin.admins.col.mailbox")}</Th>
										<Th>{t("admin.admins.col.role")}</Th>
										<Th>{t("admin.admins.col.domains")}</Th>
										<Th class="text-end">{t("admin.common.actions")}</Th>
									</tr>
								</thead>
								<tbody>
									<For each={rows()}>
										{(grant) => (
											<tr>
												<Td class="font-medium text-neutral-900" dir="ltr">
													{grant.address}
												</Td>
												<Td>{grant.role_name}</Td>
												<Td class="text-neutral-600">
													<ScopeText
														all={grant.all_domains}
														domains={grant.domains}
													/>
												</Td>
												<Td class="text-end">
													<Button
														variant="ghost"
														size="icon"
														aria-label={t("admin.admins.revokeLabel", {
															address: grant.address,
														})}
														onClick={() => setRevoking(grant)}
													>
														<Trash2 class="h-4 w-4 text-red-600" />
													</Button>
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
			<GrantDialog
				open={granting()}
				roles={roles.data() ?? []}
				onOpenChange={setGranting}
				onSaved={grants.reload}
			/>
			<ConfirmDialog
				open={revoking() !== null}
				onOpenChange={(open) => !open && setRevoking(null)}
				title={t("admin.admins.revokeTitle", { address: revoking()?.address })}
				description={t("admin.admins.revokeBody")}
				confirmLabel={t("admin.admins.revokeConfirm")}
				onConfirm={async () => {
					const grant = revoking();
					if (!grant) return;
					await api.grants.remove(grant.id);
					await grants.reload();
				}}
			/>
		</>
	);
}
