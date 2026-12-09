import { Pencil, Plus, Trash2 } from "lucide-solid";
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
import { useLanguage } from "@/components/language-provider";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { createLoader } from "@/hooks/use-resource";
import { can } from "@/lib/admin/access";
import { api, errorMessage } from "@/lib/admin/client";
import type { PermissionInfo, Role } from "@/lib/admin/types";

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
							<Table>
								<thead>
									<tr>
										<Th>{t("admin.roles.name")}</Th>
										<For each={keys()}>
											{(permission) => (
												<Th class="whitespace-nowrap font-mono normal-case">
													{permission.key}
												</Th>
											)}
										</For>
										<Th class="text-end">{t("admin.common.actions")}</Th>
									</tr>
								</thead>
								<tbody>
									<For each={rows()}>
										{(role) => (
											<tr>
												<Td class="font-medium text-neutral-900">
													{role.name}
													<Show when={role.system}>
														<Badge tone="blue" class="ms-2">
															{t("admin.roles.builtin")}
														</Badge>
													</Show>
												</Td>
												<For each={keys()}>
													{(permission) => (
														<Td class="text-center">
															<input
																type="checkbox"
																disabled
																checked={role.permissions.includes(
																	permission.key,
																)}
																aria-label={`${role.name} ${permission.key}`}
															/>
														</Td>
													)}
												</For>
												<Td class="text-end">
													<Show when={role.editable}>
														<div class="flex justify-end gap-1">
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
