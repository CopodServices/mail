"use client";

import { KeyRound, Plus, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { useAdmin } from "@/components/admin-shell";
import { ConfirmDialog } from "@/components/confirm-dialog";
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
import { useResource } from "@/hooks/use-resource";
import { api } from "@/lib/api/client";
import type { AdminUser } from "@/lib/api/types";
import { formatDateTime, formatRelative } from "@/lib/format";

const MIN_PASSWORD = 10;

function CreateAdminDialog({
	open,
	onOpenChange,
	onCreated,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onCreated: () => Promise<void>;
}) {
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		if (open) {
			setUsername("");
			setPassword("");
			setError(null);
		}
	}, [open]);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (password.length < MIN_PASSWORD)
			return setError(`Use a password of at least ${MIN_PASSWORD} characters`);
		setBusy(true);
		setError(null);
		try {
			await api.users.create(username.trim(), password);
			await onCreated();
			onOpenChange(false);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogTitle>New admin</DialogTitle>
				<DialogDescription>
					Admins manage every domain and mailbox on this server.
				</DialogDescription>
				<form onSubmit={submit} className="mt-5 space-y-4">
					<div className="space-y-1.5">
						<Label htmlFor="admin-username">Username</Label>
						<Input
							id="admin-username"
							autoFocus
							autoCapitalize="none"
							spellCheck={false}
							value={username}
							onChange={(event) => setUsername(event.target.value)}
						/>
						<p className="text-xs text-neutral-500">
							3–64 characters: letters, digits, dot, dash, underscore.
						</p>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="admin-password">Password</Label>
						<Input
							id="admin-password"
							type="password"
							autoComplete="new-password"
							value={password}
							onChange={(event) => setPassword(event.target.value)}
						/>
					</div>
					<ErrorNotice message={error} className="mb-0" />
					<DialogFooter>
						<Button variant="outline" onClick={() => onOpenChange(false)}>
							Cancel
						</Button>
						<Button type="submit" disabled={busy || !username.trim()}>
							{busy ? "Creating…" : "Create admin"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

/** Sets a password: your own needs the current one, another admin's does not. */
function PasswordDialog({
	user,
	self,
	onOpenChange,
}: {
	user: AdminUser | null;
	self: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const [current, setCurrent] = useState("");
	const [password, setPassword] = useState("");
	const [repeat, setRepeat] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [done, setDone] = useState(false);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		if (user) {
			setCurrent("");
			setPassword("");
			setRepeat("");
			setError(null);
			setDone(false);
		}
	}, [user]);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!user) return;
		if (password.length < MIN_PASSWORD)
			return setError(`Use a password of at least ${MIN_PASSWORD} characters`);
		if (password !== repeat) return setError("The two passwords differ");
		setBusy(true);
		setError(null);
		try {
			await api.users.update(user.id, {
				password,
				...(self ? { current_password: current } : {}),
			});
			setDone(true);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open={user !== null} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogTitle>
					{self
						? "Change your password"
						: `Set a password for ${user?.username}`}
				</DialogTitle>
				{done ? (
					<>
						<DialogDescription>The password was changed.</DialogDescription>
						<DialogFooter>
							<Button onClick={() => onOpenChange(false)}>Done</Button>
						</DialogFooter>
					</>
				) : (
					<form onSubmit={submit} className="mt-5 space-y-4">
						{self ? (
							<div className="space-y-1.5">
								<Label htmlFor="current-password">Current password</Label>
								<Input
									id="current-password"
									type="password"
									autoComplete="current-password"
									value={current}
									onChange={(event) => setCurrent(event.target.value)}
								/>
							</div>
						) : null}
						<div className="space-y-1.5">
							<Label htmlFor="next-password">New password</Label>
							<Input
								id="next-password"
								type="password"
								autoComplete="new-password"
								value={password}
								onChange={(event) => setPassword(event.target.value)}
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="repeat-password">Repeat it</Label>
							<Input
								id="repeat-password"
								type="password"
								autoComplete="new-password"
								value={repeat}
								onChange={(event) => setRepeat(event.target.value)}
							/>
						</div>
						<ErrorNotice message={error} className="mb-0" />
						<DialogFooter>
							<Button variant="outline" onClick={() => onOpenChange(false)}>
								Cancel
							</Button>
							<Button type="submit" disabled={busy}>
								{busy ? "Saving…" : "Change password"}
							</Button>
						</DialogFooter>
					</form>
				)}
			</DialogContent>
		</Dialog>
	);
}

export default function AdminsPage() {
	const me = useAdmin();
	const {
		data: users,
		error,
		loading,
		reload,
	} = useResource(() => api.users.list());
	const [creating, setCreating] = useState(false);
	const [passwordFor, setPasswordFor] = useState<AdminUser | null>(null);
	const [toggling, setToggling] = useState<AdminUser | null>(null);
	const [deleting, setDeleting] = useState<AdminUser | null>(null);

	return (
		<>
			<PageHeader
				title="Admins"
				description="Accounts that can sign in to this panel. You cannot remove or disable your own account, and the last active admin always stays."
				actions={
					<Button onClick={() => setCreating(true)}>
						<Plus className="h-4 w-4" />
						New admin
					</Button>
				}
			/>
			<ErrorNotice message={error} />
			<Card>
				{loading && !users ? (
					<Loading />
				) : !users?.length ? (
					<Empty>No admins.</Empty>
				) : (
					<Table>
						<thead>
							<tr>
								<Th>Username</Th>
								<Th>Status</Th>
								<Th>Last sign-in</Th>
								<Th>Created</Th>
								<Th className="text-right">Actions</Th>
							</tr>
						</thead>
						<tbody>
							{users.map((user) => {
								const self = user.id === me.id;
								return (
									<tr key={user.id}>
										<Td className="font-medium text-neutral-900">
											{user.username}
											{self ? (
												<Badge className="ml-2" tone="blue">
													you
												</Badge>
											) : null}
										</Td>
										<Td>
											{user.active ? (
												<Badge tone="green">Active</Badge>
											) : (
												<Badge tone="red">Disabled</Badge>
											)}
										</Td>
										<Td className="text-neutral-600">
											<span title={formatDateTime(user.last_login_at)}>
												{user.last_login_at
													? formatRelative(user.last_login_at)
													: "Never"}
											</span>
										</Td>
										<Td className="text-neutral-500">
											{formatDateTime(user.created_at)}
										</Td>
										<Td className="text-right">
											<div className="flex justify-end gap-1">
												<Button
													variant="outline"
													size="sm"
													onClick={() => setPasswordFor(user)}
												>
													<KeyRound className="h-3.5 w-3.5" />
													Password
												</Button>
												{self ? null : (
													<>
														<Button
															variant="outline"
															size="sm"
															onClick={() => setToggling(user)}
														>
															{user.active ? "Disable" : "Enable"}
														</Button>
														<Button
															variant="ghost"
															size="icon"
															aria-label={`Delete ${user.username}`}
															onClick={() => setDeleting(user)}
														>
															<Trash2 className="h-4 w-4 text-red-600" />
														</Button>
													</>
												)}
											</div>
										</Td>
									</tr>
								);
							})}
						</tbody>
					</Table>
				)}
			</Card>

			<CreateAdminDialog
				open={creating}
				onOpenChange={setCreating}
				onCreated={reload}
			/>
			<PasswordDialog
				user={passwordFor}
				self={passwordFor?.id === me.id}
				onOpenChange={(open) => !open && setPasswordFor(null)}
			/>
			<ConfirmDialog
				open={toggling !== null}
				onOpenChange={(open) => !open && setToggling(null)}
				title={
					toggling?.active
						? `Disable ${toggling?.username}?`
						: `Enable ${toggling?.username}?`
				}
				description={
					toggling?.active
						? "They are signed out at once and cannot sign in until enabled again."
						: "They can sign in again."
				}
				confirmLabel={toggling?.active ? "Disable" : "Enable"}
				destructive={Boolean(toggling?.active)}
				onConfirm={async () => {
					if (!toggling) return;
					await api.users.update(toggling.id, { active: !toggling.active });
					await reload();
				}}
			/>
			<ConfirmDialog
				open={deleting !== null}
				onOpenChange={(open) => !open && setDeleting(null)}
				title={`Delete ${deleting?.username}?`}
				description="The account is removed and signed out at once. Its entries in the audit log stay."
				confirmLabel="Delete admin"
				onConfirm={async () => {
					if (!deleting) return;
					await api.users.remove(deleting.id);
					await reload();
				}}
			/>
		</>
	);
}
