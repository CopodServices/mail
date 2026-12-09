import { KeyRound, Plus, Trash2 } from "lucide-solid";
import { createEffect, createSignal, For, on, Show } from "solid-js";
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
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createLoader } from "@/hooks/use-resource";
import { api, errorMessage } from "@/lib/api/client";
import type { AdminRole, AdminUser } from "@/lib/api/types";

const MIN_PASSWORD = 10;

const selectClass =
	"flex h-9 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20";

/** The domains typed into a comma, space or newline separated field. */
function parseDomains(value: string): string[] {
	return [
		...new Set(
			value
				.split(/[\s,;]+/)
				.map((part) => part.trim().toLowerCase())
				.filter(Boolean),
		),
	];
}

/** Role and domain fields, shared by the create and the access dialogs. */
function AccessFields(props: {
	idPrefix: string;
	role: AdminRole;
	onRole: (role: AdminRole) => void;
	domains: string;
	onDomains: (value: string) => void;
	lockRole?: boolean;
}) {
	const { t } = useLanguage();
	return (
		<>
			<div class="space-y-1.5">
				<Label for={`${props.idPrefix}-role`}>{t("admins.create.role")}</Label>
				<select
					id={`${props.idPrefix}-role`}
					class={selectClass}
					disabled={props.lockRole}
					value={props.role}
					onChange={(event) =>
						props.onRole(event.currentTarget.value as AdminRole)
					}
				>
					<option value="sub">{t("admins.role.sub")}</option>
					<option value="master">{t("admins.role.master")}</option>
				</select>
				<p class="text-xs text-neutral-500">
					{props.role === "master"
						? t("admins.role.masterHint")
						: t("admins.role.subHint")}
				</p>
			</div>
			<Show when={props.role === "sub"}>
				<div class="space-y-1.5">
					<Label for={`${props.idPrefix}-domains`}>
						{t("admins.create.domains")}
					</Label>
					<Input
						id={`${props.idPrefix}-domains`}
						autocapitalize="none"
						spellcheck={false}
						placeholder="a.test, b.test"
						value={props.domains}
						onInput={(event) => props.onDomains(event.currentTarget.value)}
					/>
					<p class="text-xs text-neutral-500">
						{t("admins.create.domainsHint")}
					</p>
				</div>
			</Show>
		</>
	);
}

function CreateAdminDialog(props: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onCreated: () => Promise<void>;
}) {
	const { t } = useLanguage();
	const [username, setUsername] = createSignal("");
	const [password, setPassword] = createSignal("");
	const [role, setRole] = createSignal<AdminRole>("sub");
	const [domains, setDomains] = createSignal("");
	const [error, setError] = createSignal<string | null>(null);
	const [busy, setBusy] = createSignal(false);

	createEffect(
		on(
			() => props.open,
			(open) => {
				if (!open) return;
				setUsername("");
				setPassword("");
				setRole("sub");
				setDomains("");
				setError(null);
			},
		),
	);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (password().length < MIN_PASSWORD)
			return setError(t("admins.error.password", { min: MIN_PASSWORD }));
		const assigned = role() === "sub" ? parseDomains(domains()) : [];
		if (role() === "sub" && assigned.length === 0)
			return setError(t("admins.error.domains"));
		setBusy(true);
		setError(null);
		try {
			await api.users.create(username().trim(), password(), role(), assigned);
			await props.onCreated();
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
				<DialogTitle>{t("admins.create.title")}</DialogTitle>
				<DialogDescription>{t("admins.create.description")}</DialogDescription>
				<form onSubmit={submit} class="mt-5 space-y-4">
					<div class="space-y-1.5">
						<Label for="admin-username">{t("admins.create.username")}</Label>
						<Input
							id="admin-username"
							autofocus
							autocapitalize="none"
							spellcheck={false}
							value={username()}
							onInput={(event) => setUsername(event.currentTarget.value)}
						/>
						<p class="text-xs text-neutral-500">
							{t("admins.create.usernameHint")}
						</p>
					</div>
					<div class="space-y-1.5">
						<Label for="admin-password">{t("admins.create.password")}</Label>
						<Input
							id="admin-password"
							type="password"
							autocomplete="new-password"
							value={password()}
							onInput={(event) => setPassword(event.currentTarget.value)}
						/>
					</div>
					<AccessFields
						idPrefix="create"
						role={role()}
						onRole={setRole}
						domains={domains()}
						onDomains={setDomains}
					/>
					<ErrorNotice message={error()} class="mb-0" />
					<DialogFooter>
						<Button variant="outline" onClick={() => props.onOpenChange(false)}>
							{t("common.cancel")}
						</Button>
						<Button type="submit" disabled={busy() || !username().trim()}>
							{busy()
								? t("admins.create.submitting")
								: t("admins.create.submit")}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

/** Sets a password: your own needs the current one, another admin's does not. */
function PasswordDialog(props: {
	user: AdminUser | null;
	self: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useLanguage();
	const [current, setCurrent] = createSignal("");
	const [password, setPassword] = createSignal("");
	const [repeat, setRepeat] = createSignal("");
	const [error, setError] = createSignal<string | null>(null);
	const [done, setDone] = createSignal(false);
	const [busy, setBusy] = createSignal(false);

	createEffect(() => {
		if (!props.user) return;
		setCurrent("");
		setPassword("");
		setRepeat("");
		setError(null);
		setDone(false);
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const user = props.user;
		if (!user) return;
		if (password().length < MIN_PASSWORD)
			return setError(t("admins.error.password", { min: MIN_PASSWORD }));
		if (password() !== repeat()) return setError(t("admins.error.mismatch"));
		setBusy(true);
		setError(null);
		try {
			await api.users.update(user.id, {
				password: password(),
				...(props.self ? { current_password: current() } : {}),
			});
			setDone(true);
		} catch (err) {
			setError(errorMessage(err, t));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open={props.user !== null} onOpenChange={props.onOpenChange}>
			<DialogContent>
				<DialogTitle>
					{props.self
						? t("admins.pw.titleSelf")
						: t("admins.pw.titleOther", { name: props.user?.username })}
				</DialogTitle>
				<Show
					when={!done()}
					fallback={
						<>
							<DialogDescription>{t("admins.pw.done")}</DialogDescription>
							<DialogFooter>
								<Button onClick={() => props.onOpenChange(false)}>
									{t("common.done")}
								</Button>
							</DialogFooter>
						</>
					}
				>
					<form onSubmit={submit} class="mt-5 space-y-4">
						<Show when={props.self}>
							<div class="space-y-1.5">
								<Label for="current-password">{t("admins.pw.current")}</Label>
								<Input
									id="current-password"
									type="password"
									autocomplete="current-password"
									value={current()}
									onInput={(event) => setCurrent(event.currentTarget.value)}
								/>
							</div>
						</Show>
						<div class="space-y-1.5">
							<Label for="next-password">{t("admins.pw.new")}</Label>
							<Input
								id="next-password"
								type="password"
								autocomplete="new-password"
								value={password()}
								onInput={(event) => setPassword(event.currentTarget.value)}
							/>
						</div>
						<div class="space-y-1.5">
							<Label for="repeat-password">{t("admins.pw.repeat")}</Label>
							<Input
								id="repeat-password"
								type="password"
								autocomplete="new-password"
								value={repeat()}
								onInput={(event) => setRepeat(event.currentTarget.value)}
							/>
						</div>
						<ErrorNotice message={error()} class="mb-0" />
						<DialogFooter>
							<Button
								variant="outline"
								onClick={() => props.onOpenChange(false)}
							>
								{t("common.cancel")}
							</Button>
							<Button type="submit" disabled={busy()}>
								{busy() ? t("common.saving") : t("admins.pw.submit")}
							</Button>
						</DialogFooter>
					</form>
				</Show>
			</DialogContent>
		</Dialog>
	);
}

/** Changes an admin's role and, for a sub admin, the domains they manage. */
function AccessDialog(props: {
	user: AdminUser | null;
	self: boolean;
	onOpenChange: (open: boolean) => void;
	onSaved: () => Promise<void>;
}) {
	const { t } = useLanguage();
	const [role, setRole] = createSignal<AdminRole>("sub");
	const [domains, setDomains] = createSignal("");
	const [error, setError] = createSignal<string | null>(null);
	const [busy, setBusy] = createSignal(false);

	createEffect(() => {
		const user = props.user;
		if (!user) return;
		setRole(user.role);
		setDomains(user.domains.join(", "));
		setError(null);
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const user = props.user;
		if (!user) return;
		const assigned = role() === "sub" ? parseDomains(domains()) : [];
		if (role() === "sub" && assigned.length === 0)
			return setError(t("admins.error.domains"));
		setBusy(true);
		setError(null);
		try {
			await api.users.update(user.id, {
				role: role(),
				...(role() === "sub" ? { domains: assigned } : {}),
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
		<Dialog open={props.user !== null} onOpenChange={props.onOpenChange}>
			<DialogContent>
				<DialogTitle>
					{t("admins.edit.title", { name: props.user?.username })}
				</DialogTitle>
				<form onSubmit={submit} class="mt-5 space-y-4">
					<AccessFields
						idPrefix="access"
						role={role()}
						onRole={setRole}
						domains={domains()}
						onDomains={setDomains}
						lockRole={props.self}
					/>
					<ErrorNotice message={error()} class="mb-0" />
					<DialogFooter>
						<Button variant="outline" onClick={() => props.onOpenChange(false)}>
							{t("common.cancel")}
						</Button>
						<Button type="submit" disabled={busy()}>
							{busy() ? t("common.saving") : t("admins.edit.submit")}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

export default function AdminsPage() {
	const { t } = useLanguage();
	const fmt = useFormat();
	const me = useAdmin();
	const users = createLoader(() => api.users.list());
	const [creating, setCreating] = createSignal(false);
	const [passwordFor, setPasswordFor] = createSignal<AdminUser | null>(null);
	const [accessFor, setAccessFor] = createSignal<AdminUser | null>(null);
	const [toggling, setToggling] = createSignal<AdminUser | null>(null);
	const [deleting, setDeleting] = createSignal<AdminUser | null>(null);

	return (
		<>
			<PageHeader
				title={t("admins.title")}
				description={t("admins.description")}
				actions={
					<Button onClick={() => setCreating(true)}>
						<Plus class="h-4 w-4" />
						{t("admins.new")}
					</Button>
				}
			/>
			<ErrorNotice message={users.error()} />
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
							fallback={<Empty>{t("admins.empty")}</Empty>}
						>
							<Table>
								<thead>
									<tr>
										<Th>{t("admins.col.username")}</Th>
										<Th>{t("admins.col.role")}</Th>
										<Th>{t("admins.col.domains")}</Th>
										<Th>{t("common.status")}</Th>
										<Th>{t("admins.col.lastSignIn")}</Th>
										<Th>{t("common.created")}</Th>
										<Th class="text-end">{t("common.actions")}</Th>
									</tr>
								</thead>
								<tbody>
									<For each={rows()}>
										{(user) => {
											const self = user.id === me.id;
											return (
												<tr>
													<Td class="font-medium text-neutral-900">
														{user.username}
														<Show when={self}>
															<Badge class="ms-2" tone="blue">
																{t("common.you")}
															</Badge>
														</Show>
													</Td>
													<Td>
														<Badge
															tone={user.role === "master" ? "blue" : "neutral"}
														>
															{user.role === "master"
																? t("admins.role.master")
																: t("admins.role.sub")}
														</Badge>
													</Td>
													<Td class="max-w-64 text-neutral-600">
														<Show
															when={user.role === "sub"}
															fallback={t("admins.allDomains")}
														>
															{user.domains.length
																? user.domains.join(", ")
																: t("admins.noDomains")}
														</Show>
													</Td>
													<Td>
														<Show
															when={user.active}
															fallback={
																<Badge tone="red">{t("common.disabled")}</Badge>
															}
														>
															<Badge tone="green">{t("common.active")}</Badge>
														</Show>
													</Td>
													<Td class="text-neutral-600">
														<span title={fmt.dateTime(user.last_login_at)}>
															{user.last_login_at
																? fmt.relative(user.last_login_at)
																: t("common.never")}
														</span>
													</Td>
													<Td class="text-neutral-500">
														{fmt.dateTime(user.created_at)}
													</Td>
													<Td class="text-end">
														<div class="flex justify-end gap-1">
															<Button
																variant="outline"
																size="sm"
																onClick={() => setPasswordFor(user)}
															>
																<KeyRound class="h-3.5 w-3.5" />
																{t("admins.password")}
															</Button>
															<Button
																variant="outline"
																size="sm"
																onClick={() => setAccessFor(user)}
															>
																{t("admins.edit")}
															</Button>
															<Show when={!self}>
																<Button
																	variant="outline"
																	size="sm"
																	onClick={() => setToggling(user)}
																>
																	{user.active
																		? t("common.disable")
																		: t("common.enable")}
																</Button>
																<Button
																	variant="ghost"
																	size="icon"
																	aria-label={t("admins.deleteLabel", {
																		name: user.username,
																	})}
																	onClick={() => setDeleting(user)}
																>
																	<Trash2 class="h-4 w-4 text-red-600" />
																</Button>
															</Show>
														</div>
													</Td>
												</tr>
											);
										}}
									</For>
								</tbody>
							</Table>
						</Show>
					)}
				</Show>
			</Card>

			<CreateAdminDialog
				open={creating()}
				onOpenChange={setCreating}
				onCreated={users.reload}
			/>
			<PasswordDialog
				user={passwordFor()}
				self={passwordFor()?.id === me.id}
				onOpenChange={(open) => !open && setPasswordFor(null)}
			/>
			<AccessDialog
				user={accessFor()}
				self={accessFor()?.id === me.id}
				onOpenChange={(open) => !open && setAccessFor(null)}
				onSaved={users.reload}
			/>
			<ConfirmDialog
				open={toggling() !== null}
				onOpenChange={(open) => !open && setToggling(null)}
				title={
					toggling()?.active
						? t("admins.disableTitle", { name: toggling()?.username })
						: t("admins.enableTitle", { name: toggling()?.username })
				}
				description={
					toggling()?.active ? t("admins.disableBody") : t("admins.enableBody")
				}
				confirmLabel={
					toggling()?.active ? t("common.disable") : t("common.enable")
				}
				destructive={Boolean(toggling()?.active)}
				onConfirm={async () => {
					const user = toggling();
					if (!user) return;
					await api.users.update(user.id, { active: !user.active });
					await users.reload();
				}}
			/>
			<ConfirmDialog
				open={deleting() !== null}
				onOpenChange={(open) => !open && setDeleting(null)}
				title={t("admins.deleteTitle", { name: deleting()?.username })}
				description={t("admins.deleteBody")}
				confirmLabel={t("admins.deleteConfirm")}
				onConfirm={async () => {
					const user = deleting();
					if (!user) return;
					await api.users.remove(user.id);
					await users.reload();
				}}
			/>
		</>
	);
}
