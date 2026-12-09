import { Pencil, Plus, Trash2 } from "lucide-solid";
import { createEffect, createSignal, For, on, Show } from "solid-js";
import { useAdmin } from "@/components/admin/admin-shell";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import {
	Empty,
	ErrorNotice,
	Loading,
	PageHeader,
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
import { useLanguage } from "@/components/language-provider";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { createLoader } from "@/hooks/use-resource";
import { can } from "@/lib/admin/access";
import { api, errorMessage } from "@/lib/admin/client";
import type { PermissionInfo, Role } from "@/lib/admin/types";

/** What a domain sub admin is made of (see applyDomainAdminTemplate). */
const DOMAIN_ADMIN = [
	"domains.read",
	"mailboxes.read",
	"mailboxes.create",
	"mailboxes.update",
	"mailboxes.quota",
	"mailboxes.delete",
	"mailboxes.reset_password",
];

/** The matrix: a role per row, a permission per column. */
function RoleDialog(props: {
	role: Role | "new" | null;
	permissions: PermissionInfo[];
	onOpenChange: (open: boolean) => void;
	onSaved: () => Promise<void>;
}) {
	const { t } = useLanguage();
	const me = useAdmin();
	const [name, setName] = createSignal("");
	const [picked, setPicked] = createSignal<Set<string>>(new Set());
	const [error, setError] = createSignal<string | null>(null);
	const [busy, setBusy] = createSignal(false);
	const existing = () =>
		props.role && props.role !== "new" ? props.role : null;

	createEffect(
		on(
			() => props.role,
			(role) => {
				if (!role) return;
				setName(role === "new" ? "" : role.name);
				setPicked(new Set(role === "new" ? [] : role.permissions));
				setError(null);
			},
		),
	);

	// A sub admin for one domain: its mailboxes and their quota, and a view of the
	// domain. Only what the creator holds themselves can be ticked.
	function applyDomainAdminTemplate() {
		const held = (key: string) =>
			props.permissions.some((permission) => permission.key === key) &&
			can(me, key);
		if (!name().trim()) setName(t("admin.roles.template.domainAdminName"));
		setPicked(new Set(DOMAIN_ADMIN.filter(held)));
	}

	function toggle(key: string, on: boolean) {
		const next = new Set(picked());
		if (on) next.add(key);
		else next.delete(key);
		setPicked(next);
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!name().trim()) return setError(t("admin.roles.error.name"));
		setBusy(true);
		setError(null);
		try {
			const input = { name: name().trim(), permissions: [...picked()] };
			const role = existing();
			if (role) await api.roles.update(role.id, input);
			else await api.roles.create(input);
			await props.onSaved();
			props.onOpenChange(false);
		} catch (err) {
			setError(errorMessage(err, t));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open={props.role !== null} onOpenChange={props.onOpenChange}>
			<DialogContent class="max-w-lg">
				<DialogTitle>
					{existing() ? t("admin.roles.edit") : t("admin.roles.new")}
				</DialogTitle>
				<DialogDescription>{t("admin.roles.dialogHint")}</DialogDescription>
				<form onSubmit={submit} class="mt-4 space-y-4">
					<ErrorNotice message={error()} />
					<div class="space-y-1.5">
						<Label for="role-name">{t("admin.roles.name")}</Label>
						<Input
							id="role-name"
							value={name()}
							onInput={(event) => setName(event.currentTarget.value)}
						/>
					</div>
					<Show when={!existing()}>
						<Button variant="outline" onClick={applyDomainAdminTemplate}>
							{t("admin.roles.template.domainAdmin")}
						</Button>
					</Show>
					<div class="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
						<For each={props.permissions}>
							{(permission) => {
								const held = () =>
									can(me, permission.key) &&
									(permission.scoped || me.permissions[permission.key]?.all);
								return (
									<label
										class="flex items-center gap-2 text-sm"
										classList={{ "text-neutral-400": !held() }}
									>
										<input
											type="checkbox"
											disabled={!held()}
											checked={picked().has(permission.key)}
											onChange={(event) =>
												toggle(permission.key, event.currentTarget.checked)
											}
										/>
										<span class="font-mono text-xs">{permission.key}</span>
										<Show when={!permission.scoped}>
											<Badge tone="amber">{t("admin.roles.global")}</Badge>
										</Show>
									</label>
								);
							}}
						</For>
					</div>
					<DialogFooter>
						<Button variant="outline" onClick={() => props.onOpenChange(false)}>
							{t("admin.common.cancel")}
						</Button>
						<Button type="submit" disabled={busy()}>
							{t("admin.common.save")}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

export default function RolesPage() {
	const { t } = useLanguage();
	const me = useAdmin();
	const roles = createLoader(() => api.roles.list());
	const permissions = createLoader(() => api.permissions());
	const [editing, setEditing] = createSignal<Role | "new" | null>(null);
	const [deleting, setDeleting] = createSignal<Role | null>(null);
	const keys = () => permissions.data() ?? [];

	return (
		<>
			<PageHeader
				title={t("admin.roles.title")}
				description={t("admin.roles.description")}
				actions={
					<Show when={can(me, "roles.manage")}>
						<Button onClick={() => setEditing("new")}>
							<Plus class="h-4 w-4" />
							{t("admin.roles.new")}
						</Button>
					</Show>
				}
			/>
			<ErrorNotice message={roles.error() ?? permissions.error()} />
			<Card>
				<Show
					when={roles.data()}
					fallback={
						<Show when={roles.loading()}>
							<Loading />
						</Show>
					}
				>
					{(rows) => (
						<Show
							when={rows().length}
							fallback={<Empty>{t("admin.roles.empty")}</Empty>}
						>
							<ul class="divide-y divide-neutral-100">
								<For each={rows()}>
									{(role) => (
										<li class="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:justify-between">
											<div class="min-w-0">
												<p class="font-medium text-neutral-900">
													{role.name}
													<Show when={role.system}>
														<Badge tone="blue" class="ms-2">
															{t("admin.roles.builtin")}
														</Badge>
													</Show>
												</p>
												<ul class="mt-2 flex flex-wrap gap-1.5">
													<For each={keys()}>
														{(permission) => (
															<Show
																when={role.permissions.includes(permission.key)}
															>
																<li class="rounded-md bg-neutral-100 px-2 py-0.5 font-mono text-xs text-neutral-700">
																	{permission.key}
																</li>
															</Show>
														)}
													</For>
												</ul>
											</div>
											<Show when={role.editable}>
												<div class="flex shrink-0 gap-1 sm:justify-end">
													<Button
														variant="ghost"
														size="icon"
														aria-label={t("admin.roles.editLabel", {
															name: role.name,
														})}
														onClick={() => setEditing(role)}
													>
														<Pencil class="h-4 w-4" />
													</Button>
													<Button
														variant="ghost"
														size="icon"
														aria-label={t("admin.roles.deleteLabel", {
															name: role.name,
														})}
														onClick={() => setDeleting(role)}
													>
														<Trash2 class="h-4 w-4 text-red-600" />
													</Button>
												</div>
											</Show>
										</li>
									)}
								</For>
							</ul>
						</Show>
					)}
				</Show>
			</Card>
			<RoleDialog
				role={editing()}
				permissions={keys()}
				onOpenChange={(open) => !open && setEditing(null)}
				onSaved={roles.reload}
			/>
			<ConfirmDialog
				open={deleting() !== null}
				onOpenChange={(open) => !open && setDeleting(null)}
				title={t("admin.roles.deleteTitle", { name: deleting()?.name })}
				description={t("admin.roles.deleteBody")}
				confirmLabel={t("admin.roles.deleteConfirm")}
				onConfirm={async () => {
					const role = deleting();
					if (!role) return;
					await api.roles.remove(role.id);
					await roles.reload();
				}}
			/>
		</>
	);
}
