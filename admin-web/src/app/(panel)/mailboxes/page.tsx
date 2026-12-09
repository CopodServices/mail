"use client";

import { KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState } from "react";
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
import { Input, Select } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useResource } from "@/hooks/use-resource";
import { api } from "@/lib/api/client";
import type { Mailbox, MailboxUpdate } from "@/lib/api/types";
import {
	formatBytes,
	formatDateTime,
	generatePassword,
	isEmailAddress,
	parseQuota,
	quotaInput,
	quotaPercent,
} from "@/lib/format";
import { cn } from "@/lib/utils";

function UsageMeter({ used, quota }: { used: number; quota: number }) {
	const percent = quotaPercent(used, quota);
	return (
		<div className="min-w-32">
			<div className="flex justify-between text-xs text-neutral-600">
				<span>{formatBytes(used)}</span>
				<span>{quota > 0 ? `of ${formatBytes(quota)}` : "unlimited"}</span>
			</div>
			{percent !== null ? (
				<div className="mt-1 h-1.5 overflow-hidden rounded-full bg-neutral-100">
					<div
						className={cn(
							"h-full rounded-full",
							percent >= 90
								? "bg-red-500"
								: percent >= 75
									? "bg-amber-500"
									: "bg-blue-600",
						)}
						style={{ width: `${percent}%` }}
					/>
				</div>
			) : null}
		</div>
	);
}

function PasswordField({
	id,
	value,
	onChange,
	placeholder,
}: {
	id: string;
	value: string;
	onChange: (value: string) => void;
	placeholder?: string;
}) {
	return (
		<div className="flex gap-2">
			<Input
				id={id}
				type="text"
				autoComplete="new-password"
				spellCheck={false}
				className="font-mono"
				placeholder={placeholder}
				value={value}
				onChange={(event) => onChange(event.target.value)}
			/>
			<Button variant="outline" onClick={() => onChange(generatePassword())}>
				<KeyRound className="h-4 w-4" />
				Generate
			</Button>
		</div>
	);
}

function CreateMailboxDialog({
	open,
	onOpenChange,
	domains,
	defaultDomain,
	onCreated,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	domains: string[];
	defaultDomain: string;
	onCreated: () => Promise<void>;
}) {
	const [local, setLocal] = useState("");
	const [domain, setDomain] = useState(defaultDomain);
	const [password, setPassword] = useState("");
	const [quota, setQuota] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		if (open) {
			setLocal("");
			setDomain(defaultDomain || domains[0] || "");
			setPassword(generatePassword());
			setQuota("");
			setError(null);
		}
	}, [open, defaultDomain, domains]);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const address = `${local.trim()}@${domain}`.toLowerCase();
		const quotaBytes = parseQuota(quota);
		if (!isEmailAddress(address)) return setError("Enter a valid address");
		if (password.length < 8)
			return setError("Use a password of at least 8 characters");
		if (quotaBytes === null)
			return setError("Write the quota as e.g. 500 MB or 2 GB");
		setBusy(true);
		setError(null);
		try {
			await api.mailboxes.create({
				address,
				password,
				quota_bytes: quotaBytes,
			});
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
				<DialogTitle>New mailbox</DialogTitle>
				<DialogDescription>
					Share the password with its owner; they can sign in to webmail or a
					mail app with it.
				</DialogDescription>
				<form onSubmit={submit} className="mt-5 space-y-4">
					<div className="space-y-1.5">
						<Label htmlFor="local">Address</Label>
						<div className="flex items-center gap-2">
							<Input
								id="local"
								autoFocus
								autoCapitalize="none"
								spellCheck={false}
								placeholder="name"
								value={local}
								onChange={(event) => setLocal(event.target.value)}
							/>
							<span className="text-neutral-500">@</span>
							<Select
								aria-label="Domain"
								value={domain}
								onChange={(event) => setDomain(event.target.value)}
							>
								{domains.map((name) => (
									<option key={name} value={name}>
										{name}
									</option>
								))}
							</Select>
						</div>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="new-password">Password</Label>
						<PasswordField
							id="new-password"
							value={password}
							onChange={setPassword}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="quota">Storage quota</Label>
						<Input
							id="quota"
							placeholder="Unlimited (or e.g. 2 GB)"
							value={quota}
							onChange={(event) => setQuota(event.target.value)}
						/>
					</div>
					<ErrorNotice message={error} className="mb-0" />
					<DialogFooter>
						<Button variant="outline" onClick={() => onOpenChange(false)}>
							Cancel
						</Button>
						<Button type="submit" disabled={busy || !local.trim() || !domain}>
							{busy ? "Creating…" : "Create mailbox"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

function EditMailboxDialog({
	mailbox,
	onOpenChange,
	onSaved,
}: {
	mailbox: Mailbox | null;
	onOpenChange: (open: boolean) => void;
	onSaved: () => Promise<void>;
}) {
	const [displayName, setDisplayName] = useState("");
	const [forwardTo, setForwardTo] = useState("");
	const [quota, setQuota] = useState("");
	const [active, setActive] = useState(true);
	const [password, setPassword] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		if (!mailbox) return;
		setDisplayName(mailbox.display_name ?? "");
		setForwardTo(mailbox.forward_to ?? "");
		setQuota(quotaInput(mailbox.quota_bytes));
		setActive(mailbox.active);
		setPassword("");
		setError(null);
	}, [mailbox]);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!mailbox) return;
		const quotaBytes = parseQuota(quota);
		if (quotaBytes === null)
			return setError("Write the quota as e.g. 500 MB or 2 GB");
		if (forwardTo.trim() && !isEmailAddress(forwardTo))
			return setError("The forwarding address is not an email address");
		if (password && password.length < 8)
			return setError("Use a password of at least 8 characters");

		// Send only what changed.
		const patch: MailboxUpdate = {};
		const name = displayName.trim() || null;
		if (name !== (mailbox.display_name ?? null)) patch.display_name = name;
		const forward = forwardTo.trim() || null;
		if (forward !== (mailbox.forward_to ?? null)) patch.forward_to = forward;
		if (quotaBytes !== mailbox.quota_bytes) patch.quota_bytes = quotaBytes;
		if (active !== mailbox.active) patch.active = active;
		if (password) patch.password = password;
		if (Object.keys(patch).length === 0) {
			onOpenChange(false);
			return;
		}
		setBusy(true);
		setError(null);
		try {
			await api.mailboxes.update(mailbox.address, patch);
			await onSaved();
			onOpenChange(false);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open={mailbox !== null} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogTitle>Edit mailbox</DialogTitle>
				<DialogDescription className="font-mono">
					{mailbox?.address}
				</DialogDescription>
				<form onSubmit={submit} className="mt-5 space-y-4">
					<div className="space-y-1.5">
						<Label htmlFor="display-name">Display name</Label>
						<Input
							id="display-name"
							value={displayName}
							onChange={(event) => setDisplayName(event.target.value)}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="forward-to">Forward a copy to</Label>
						<Input
							id="forward-to"
							type="email"
							placeholder="Off"
							value={forwardTo}
							onChange={(event) => setForwardTo(event.target.value)}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="edit-quota">Storage quota</Label>
						<Input
							id="edit-quota"
							placeholder="Unlimited (or e.g. 2 GB)"
							value={quota}
							onChange={(event) => setQuota(event.target.value)}
						/>
						<p className="text-xs text-neutral-500">
							Uses {formatBytes(mailbox?.used_bytes ?? 0)} now. Mail that would
							go over the quota is deferred, not lost.
						</p>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="reset-password">New password</Label>
						<PasswordField
							id="reset-password"
							value={password}
							onChange={setPassword}
							placeholder="Leave empty to keep the current one"
						/>
					</div>
					<label className="flex items-center gap-2 text-sm">
						<input
							type="checkbox"
							className="h-4 w-4 accent-blue-600"
							checked={active}
							onChange={(event) => setActive(event.target.checked)}
						/>
						Active (can receive, send and sign in)
					</label>
					<ErrorNotice message={error} className="mb-0" />
					<DialogFooter>
						<Button variant="outline" onClick={() => onOpenChange(false)}>
							Cancel
						</Button>
						<Button type="submit" disabled={busy}>
							{busy ? "Saving…" : "Save"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

export default function MailboxesPage() {
	const [domain, setDomain] = useState("");
	const [search, setSearch] = useState("");
	const [creating, setCreating] = useState(false);
	const [editing, setEditing] = useState<Mailbox | null>(null);
	const [deleting, setDeleting] = useState<Mailbox | null>(null);

	// ?domain= arrives from the domains page; read it once in the browser.
	useEffect(() => {
		const fromUrl = new URLSearchParams(window.location.search).get("domain");
		if (fromUrl) setDomain(fromUrl);
	}, []);

	const domains = useResource(() => api.domains.list());
	const mailboxes = useResource(
		() => api.mailboxes.list(domain || undefined),
		[domain],
	);

	const visible = useMemo(() => {
		const needle = search.trim().toLowerCase();
		const rows = mailboxes.data ?? [];
		if (!needle) return rows;
		return rows.filter(
			(row) =>
				row.address.includes(needle) ||
				(row.display_name ?? "").toLowerCase().includes(needle),
		);
	}, [mailboxes.data, search]);

	const domainNames = (domains.data ?? []).map((row) => row.name);

	function chooseDomain(value: string) {
		setDomain(value);
		const url = value
			? `?domain=${encodeURIComponent(value)}`
			: window.location.pathname;
		window.history.replaceState(null, "", url);
	}

	return (
		<>
			<PageHeader
				title="Mailboxes"
				description="Every mailbox, its storage and its state."
				actions={
					<Button
						onClick={() => setCreating(true)}
						disabled={!domainNames.length}
					>
						<Plus className="h-4 w-4" />
						New mailbox
					</Button>
				}
			/>
			<div className="mb-4 flex flex-wrap gap-2">
				<Select
					aria-label="Filter by domain"
					value={domain}
					onChange={(event) => chooseDomain(event.target.value)}
				>
					<option value="">All domains</option>
					{domainNames.map((name) => (
						<option key={name} value={name}>
							{name}
						</option>
					))}
				</Select>
				<Input
					className="max-w-xs"
					placeholder="Search address or name"
					value={search}
					onChange={(event) => setSearch(event.target.value)}
				/>
			</div>
			<ErrorNotice message={mailboxes.error ?? domains.error} />
			<Card>
				{mailboxes.loading && !mailboxes.data ? (
					<Loading />
				) : !visible.length ? (
					<Empty>{search ? "No mailbox matches." : "No mailboxes yet."}</Empty>
				) : (
					<Table>
						<thead>
							<tr>
								<Th>Address</Th>
								<Th>Status</Th>
								<Th>Storage</Th>
								<Th>Forwarding</Th>
								<Th>Created</Th>
								<Th className="text-right">Actions</Th>
							</tr>
						</thead>
						<tbody>
							{visible.map((mailbox) => (
								<tr key={mailbox.id}>
									<Td>
										<p className="font-medium text-neutral-900">
											{mailbox.address}
										</p>
										{mailbox.display_name ? (
											<p className="text-xs text-neutral-500">
												{mailbox.display_name}
											</p>
										) : null}
									</Td>
									<Td>
										{mailbox.active ? (
											<Badge tone="green">Active</Badge>
										) : (
											<Badge tone="red">Disabled</Badge>
										)}
									</Td>
									<Td>
										<UsageMeter
											used={mailbox.used_bytes}
											quota={mailbox.quota_bytes}
										/>
									</Td>
									<Td className="text-neutral-600">
										{mailbox.forward_to ?? "—"}
									</Td>
									<Td className="text-neutral-500">
										{formatDateTime(mailbox.created_at)}
									</Td>
									<Td className="text-right">
										<div className="flex justify-end gap-1">
											<Button
												variant="ghost"
												size="icon"
												aria-label={`Edit ${mailbox.address}`}
												onClick={() => setEditing(mailbox)}
											>
												<Pencil className="h-4 w-4" />
											</Button>
											<Button
												variant="ghost"
												size="icon"
												aria-label={`Delete ${mailbox.address}`}
												onClick={() => setDeleting(mailbox)}
											>
												<Trash2 className="h-4 w-4 text-red-600" />
											</Button>
										</div>
									</Td>
								</tr>
							))}
						</tbody>
					</Table>
				)}
			</Card>

			<CreateMailboxDialog
				open={creating}
				onOpenChange={setCreating}
				domains={domainNames}
				defaultDomain={domain}
				onCreated={mailboxes.reload}
			/>
			<EditMailboxDialog
				mailbox={editing}
				onOpenChange={(open) => !open && setEditing(null)}
				onSaved={mailboxes.reload}
			/>
			<ConfirmDialog
				open={deleting !== null}
				onOpenChange={(open) => !open && setDeleting(null)}
				title={`Delete ${deleting?.address}?`}
				description="The mailbox and all of its mail are deleted. It cannot be undone."
				confirmLabel="Delete mailbox"
				confirmText={deleting?.address}
				onConfirm={async () => {
					if (!deleting) return;
					await api.mailboxes.remove(deleting.address);
					await mailboxes.reload();
				}}
			/>
		</>
	);
}
