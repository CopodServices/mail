import { KeyRound, Plus, Power, Trash2 } from "lucide-solid";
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
import { api, errorMessage } from "@/lib/admin/client";
import type { AdminUser } from "@/lib/admin/types";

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

export default function UsersPage() {
	const { t } = useLanguage();
	const users = createLoader(() => api.users.list());
	const [dialog, setDialog] = createSignal<{ user: AdminUser | null } | null>(
		null,
	);
	const [removing, setRemoving] = createSignal<AdminUser | null>(null);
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
