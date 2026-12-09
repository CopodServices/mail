import {
	KeyRound,
	Pencil,
	Plus,
	Power,
	ShieldCheck,
	Trash2,
} from "lucide-solid";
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
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { createLoader } from "@/hooks/use-resource";
import { can } from "@/lib/admin/access";
import { api, errorMessage } from "@/lib/admin/client";
import type { AdminUser, Grant } from "@/lib/admin/types";

/** A dialog that takes a login (new users only) and a password. */
function UserDialog(props: {
	open: boolean;
	user: AdminUser | null;
	onOpenChange: (open: boolean) => void;
	onSaved: () => Promise<void>;
}) {
	const { t } = useLanguage();
	const [login, setLogin] = createSignal("");
	const [password, setPassword] = createSignal("");
	const [error, setError] = createSignal<string | null>(null);
	const [busy, setBusy] = createSignal(false);

	createEffect(
		on(
			() => props.open,
			(open) => {
				if (!open) return;
				setLogin("");
				setPassword("");
				setError(null);
			},
		),
	);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (password().length < 10)
			return setError(t("admin.users.error.password"));
		if (!props.user && !login().trim())
			return setError(t("admin.users.error.login"));
		setBusy(true);
		setError(null);
		try {
			if (props.user)
				await api.users.update(props.user.id, { password: password() });
			else
				await api.users.create({
					login: login().trim().toLowerCase(),
					password: password(),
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
				<DialogTitle>
					{props.user
						? t("admin.users.reset.title", { login: props.user.login })
						: t("admin.users.new.title")}
				</DialogTitle>
				<DialogDescription>
					{props.user
						? t("admin.users.reset.description")
						: t("admin.users.new.description")}
				</DialogDescription>
				<form onSubmit={submit} class="mt-4 space-y-4">
					<ErrorNotice message={error()} />
					<Show when={!props.user}>
						<div class="space-y-1.5">
							<Label for="user-login">{t("admin.users.col.login")}</Label>
							<Input
								id="user-login"
								autocapitalize="none"
								spellcheck={false}
								value={login()}
								onInput={(event) => setLogin(event.currentTarget.value)}
							/>
						</div>
					</Show>
					<div class="space-y-1.5">
						<Label for="user-password">{t("admin.users.password")}</Label>
						<Input
							id="user-password"
							type="password"
							autocomplete="new-password"
							value={password()}
							onInput={(event) => setPassword(event.currentTarget.value)}
						/>
					</div>
					<DialogFooter>
						<Button variant="outline" onClick={() => props.onOpenChange(false)}>
							{t("admin.common.cancel")}
						</Button>
						<Button type="submit" disabled={busy()}>
							{t("admin.users.save")}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

const selectClass =
	"flex h-9 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20";

/**
 * A user's roles and the domains each covers: add a role, change its domains,
 * or take it back. Within what the caller holds themselves (the server decides).
 */
function AccessDialog(props: {
	user: AdminUser | null;
	onOpenChange: (open: boolean) => void;
	onChanged: () => Promise<void>;
}) {
	const { t } = useLanguage();
	const grants = createLoader(() => api.grants.list());
	const roles = createLoader(() => api.roles.list());
	const [editing, setEditing] = createSignal<Grant | null>(null);
	const [roleId, setRoleId] = createSignal("");
	const [all, setAll] = createSignal(false);
	const [domains, setDomains] = createSignal("");
	const [error, setError] = createSignal<string | null>(null);
	const [busy, setBusy] = createSignal(false);

	const mine = () =>
		(grants.data() ?? []).filter(
			(grant) => grant.address === props.user?.login,
		);
	const free = () => {
		const held = new Set(mine().map((grant) => grant.role_id));
		return (roles.data() ?? []).filter((role) => !held.has(role.id));
	};

	function startAdd() {
		setEditing(null);
		setRoleId(free()[0]?.id ?? "");
		setAll(false);
		setDomains("");
		setError(null);
	}
	function startEdit(grant: Grant) {
		setEditing(grant);
		setRoleId(grant.role_id);
		setAll(grant.all_domains);
		setDomains(grant.domains.join(", "));
		setError(null);
	}

	createEffect(
		on(
			() => props.user,
			(user) => {
				if (!user) return;
				void grants.reload();
				void roles.reload();
				startAdd();
			},
		),
	);

	async function reloadAll() {
		await grants.reload();
		await props.onChanged();
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		const user = props.user;
		if (!user || !roleId()) return setError(t("admin.admins.error.required"));
		const list = parseDomains(domains());
		if (!all() && list.length === 0)
			return setError(t("admin.admins.error.domains"));
		setBusy(true);
		setError(null);
		try {
			const body = {
				role_id: roleId(),
				all_domains: all(),
				domains: all() ? [] : list,
			};
			const current = editing();
			if (current) await api.grants.update(current.id, body);
			else await api.grants.create({ address: user.login, ...body });
			await reloadAll();
			startAdd();
		} catch (err) {
			setError(errorMessage(err, t));
		} finally {
			setBusy(false);
		}
	}

	async function revoke(grant: Grant) {
		setError(null);
		try {
			await api.grants.remove(grant.id);
			await reloadAll();
			if (editing()?.id === grant.id) startAdd();
		} catch (err) {
			setError(errorMessage(err, t));
		}
	}

	return (
		<Dialog open={props.user !== null} onOpenChange={props.onOpenChange}>
			<DialogContent>
				<DialogTitle>
					{t("admin.users.access.title", { login: props.user?.login })}
				</DialogTitle>
				<DialogDescription>
					{t("admin.users.access.description")}
				</DialogDescription>
				<div class="mt-4 space-y-4">
					<ErrorNotice message={error() ?? grants.error() ?? roles.error()} />
					<Show
						when={mine().length}
						fallback={
							<p class="text-sm text-neutral-500">
								{t("admin.users.access.none")}
							</p>
						}
					>
						<ul class="divide-y divide-neutral-100 rounded-lg border border-neutral-200">
							<For each={mine()}>
								{(grant) => (
									<li class="flex items-center justify-between gap-3 px-3 py-2 text-sm">
										<div class="min-w-0">
											<p class="font-medium text-neutral-900">
												{grant.role_name}
											</p>
											<p class="truncate text-xs text-neutral-500">
												<ScopeText
													all={grant.all_domains}
													domains={grant.domains}
												/>
											</p>
										</div>
										<div class="flex shrink-0 gap-1">
											<Button
												variant="ghost"
												size="icon"
												aria-label={t("admin.users.access.edit", {
													role: grant.role_name,
												})}
												onClick={() => startEdit(grant)}
											>
												<Pencil class="h-4 w-4" />
											</Button>
											<Button
												variant="ghost"
												size="icon"
												aria-label={t("admin.admins.revokeLabel", {
													address: grant.role_name,
												})}
												onClick={() => void revoke(grant)}
											>
												<Trash2 class="h-4 w-4 text-red-600" />
											</Button>
										</div>
									</li>
								)}
							</For>
						</ul>
					</Show>
					<Show when={editing() || free().length}>
						<form
							onSubmit={save}
							class="space-y-3 border-t border-neutral-100 pt-4"
						>
							<p class="text-sm font-medium text-neutral-800">
								{editing()
									? t("admin.users.access.editing", {
											role: editing()?.role_name,
										})
									: t("admin.users.access.add")}
							</p>
							<Show when={!editing()}>
								<select
									class={selectClass}
									aria-label={t("admin.admins.col.role")}
									value={roleId()}
									onChange={(event) => setRoleId(event.currentTarget.value)}
								>
									<For each={free()}>
										{(role) => (
											<option value={role.id} selected={role.id === roleId()}>
												{role.name}
											</option>
										)}
									</For>
								</select>
							</Show>
							<ScopeFields
								idPrefix="access"
								permission="admins.manage"
								all={all()}
								onAll={setAll}
								domains={domains()}
								onDomains={setDomains}
							/>
							<div class="flex justify-end gap-2">
								<Show when={editing()}>
									<Button variant="outline" onClick={startAdd}>
										{t("admin.common.cancel")}
									</Button>
								</Show>
								<Button type="submit" disabled={busy()}>
									{editing()
										? t("admin.common.save")
										: t("admin.admins.grant.submit")}
								</Button>
							</div>
						</form>
					</Show>
				</div>
				<DialogFooter>
					<Button variant="outline" onClick={() => props.onOpenChange(false)}>
						{t("admin.users.access.done")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

export default function UsersPage() {
	const { t } = useLanguage();
	const users = createLoader(() => api.users.list());
	const [dialog, setDialog] = createSignal<{ user: AdminUser | null } | null>(
		null,
	);
	const [removing, setRemoving] = createSignal<AdminUser | null>(null);
	const [managing, setManaging] = createSignal<AdminUser | null>(null);
	const me = useAdmin();
	const [error, setError] = createSignal<string | null>(null);

	async function toggle(user: AdminUser) {
		setError(null);
		try {
			await api.users.update(user.id, { active: !user.active });
			await users.reload();
		} catch (err) {
			setError(errorMessage(err, t));
		}
	}

	return (
		<>
			<PageHeader
				title={t("admin.users.title")}
				description={t("admin.users.description")}
				actions={
					<Button onClick={() => setDialog({ user: null })}>
						<Plus class="h-4 w-4" />
						{t("admin.users.new")}
					</Button>
				}
			/>
			<ErrorNotice message={error() ?? users.error()} />
			<Card>
				<Show
					when={users.data()}
					fallback={
						<Show when={users.loading()}>
							<Loading />
						</Show>
					}
				>
					{(rows) => (
						<Show
							when={rows().length}
							fallback={<Empty>{t("admin.users.empty")}</Empty>}
						>
							<Table>
								<thead>
									<tr>
										<Th>{t("admin.users.col.login")}</Th>
										<Th>{t("admin.users.col.mailbox")}</Th>
										<Th>{t("admin.users.col.roles")}</Th>
										<Th class="text-end">{t("admin.common.actions")}</Th>
									</tr>
								</thead>
								<tbody>
									<For each={rows()}>
										{(user) => (
											<tr>
												<Td class="font-medium text-neutral-900" dir="ltr">
													{user.login}
													<Show when={!user.active}>
														<Badge class="ms-2">
															{t("admin.users.inactive")}
														</Badge>
													</Show>
												</Td>
												<Td class="text-neutral-600" dir="ltr">
													{user.mailbox ?? t("admin.users.noMailbox")}
												</Td>
												<Td class="text-neutral-600">
													{user.roles.length
														? user.roles.join(", ")
														: t("admin.users.noRoles")}
												</Td>
												<Td class="text-end">
													<Show when={can(me, "admins.manage")}>
														<Button
															variant="ghost"
															size="icon"
															aria-label={t("admin.users.access.title", {
																login: user.login,
															})}
															onClick={() => setManaging(user)}
														>
															<ShieldCheck class="h-4 w-4" />
														</Button>
													</Show>
													<Button
														variant="ghost"
														size="icon"
														aria-label={t("admin.users.reset.title", {
															login: user.login,
														})}
														onClick={() => setDialog({ user })}
													>
														<KeyRound class="h-4 w-4" />
													</Button>
													<Button
														variant="ghost"
														size="icon"
														aria-label={t("admin.users.toggle", {
															login: user.login,
														})}
														onClick={() => void toggle(user)}
													>
														<Power class="h-4 w-4" />
													</Button>
													<Show when={!user.mailbox}>
														<Button
															variant="ghost"
															size="icon"
															aria-label={t("admin.users.delete.title", {
																login: user.login,
															})}
															onClick={() => setRemoving(user)}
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
			<AccessDialog
				user={managing()}
				onOpenChange={(open) => !open && setManaging(null)}
				onChanged={users.reload}
			/>
			<UserDialog
				open={dialog() !== null}
				user={dialog()?.user ?? null}
				onOpenChange={(open) => !open && setDialog(null)}
				onSaved={users.reload}
			/>
			<ConfirmDialog
				open={removing() !== null}
				onOpenChange={(open) => !open && setRemoving(null)}
				title={t("admin.users.delete.title", { login: removing()?.login })}
				description={t("admin.users.delete.body")}
				confirmLabel={t("admin.users.delete.confirm")}
				onConfirm={async () => {
					const user = removing();
					if (!user) return;
					await api.users.remove(user.id);
					await users.reload();
				}}
			/>
		</>
	);
}
