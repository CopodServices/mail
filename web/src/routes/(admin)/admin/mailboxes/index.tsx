import { useSearchParams } from "@solidjs/router";
import { KeyRound, Pencil, Plus, Trash2 } from "lucide-solid";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	on,
	Show,
} from "solid-js";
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
import { Input, Select } from "@/components/admin/ui/input";
import { Label } from "@/components/admin/ui/label";
import { useFormat, useLanguage } from "@/components/language-provider";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { createLoader } from "@/hooks/use-resource";
import { can, canIn, domainsFor } from "@/lib/admin/access";
import { api, errorMessage } from "@/lib/admin/client";
import {
	formatBytes,
	generatePassword,
	isEmailAddress,
	parseQuota,
	quotaInput,
	quotaPercent,
} from "@/lib/admin/format";
import type { Mailbox, MailboxUpdate } from "@/lib/admin/types";
import { cn } from "@/lib/utils";

function UsageMeter(props: { used: number; quota: number }) {
	const { t } = useLanguage();
	const percent = () => quotaPercent(props.used, props.quota);
	return (
		<div class="min-w-32">
			<div class="flex justify-between gap-2 text-xs text-neutral-600">
				<span>{formatBytes(props.used)}</span>
				<span>
					{props.quota > 0
						? t("admin.mailboxes.ofQuota", { quota: formatBytes(props.quota) })
						: t("admin.mailboxes.unlimited")}
				</span>
			</div>
			<Show when={percent() !== null}>
				<div class="mt-1 h-1.5 overflow-hidden rounded-full bg-neutral-100">
					<div
						class={cn(
							"h-full rounded-full",
							(percent() ?? 0) >= 90
								? "bg-red-500"
								: (percent() ?? 0) >= 75
									? "bg-amber-500"
									: "bg-blue-600",
						)}
						style={{ width: `${percent()}%` }}
					/>
				</div>
			</Show>
		</div>
	);
}

function PasswordField(props: {
	id: string;
	value: string;
	onChange: (value: string) => void;
	placeholder?: string;
}) {
	const { t } = useLanguage();
	return (
		<div class="flex gap-2">
			<Input
				id={props.id}
				type="text"
				autocomplete="new-password"
				spellcheck={false}
				class="font-mono"
				placeholder={props.placeholder}
				value={props.value}
				onInput={(event) => props.onChange(event.currentTarget.value)}
			/>
			<Button
				variant="outline"
				onClick={() => props.onChange(generatePassword())}
			>
				<KeyRound class="h-4 w-4" />
				{t("admin.common.generate")}
			</Button>
		</div>
	);
}

function CreateMailboxDialog(props: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	domains: string[];
	defaultDomain: string;
	/** Whether the caller may set a quota for a mailbox in this domain. */
	canQuota: (domain: string) => boolean;
	onCreated: () => Promise<void>;
}) {
	const { t } = useLanguage();
	const [local, setLocal] = createSignal("");
	const [domain, setDomain] = createSignal("");
	const [password, setPassword] = createSignal("");
	const [quota, setQuota] = createSignal("");
	const [error, setError] = createSignal<string | null>(null);
	const [busy, setBusy] = createSignal(false);

	createEffect(
		on(
			() => props.open,
			(open) => {
				if (!open) return;
				setLocal("");
				setDomain(props.defaultDomain || props.domains[0] || "");
				setPassword(generatePassword());
				setQuota("");
				setError(null);
			},
		),
	);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const address = `${local().trim()}@${domain()}`.toLowerCase();
		const quotaBytes = parseQuota(quota());
		if (!isEmailAddress(address))
			return setError(t("admin.mailboxes.error.address"));
		if (password().length < 8)
			return setError(t("admin.mailboxes.error.password"));
		if (quotaBytes === null) return setError(t("admin.mailboxes.error.quota"));
		setBusy(true);
		setError(null);
		try {
			await api.mailboxes.create({
				address,
				password: password(),
				quota_bytes: props.canQuota(domain()) ? quotaBytes : 0,
			});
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
				<DialogTitle>{t("admin.mailboxes.create.title")}</DialogTitle>
				<DialogDescription>
					{t("admin.mailboxes.create.description")}
				</DialogDescription>
				<form onSubmit={submit} class="mt-5 space-y-4">
					<div class="space-y-1.5">
						<Label for="local">{t("admin.mailboxes.create.address")}</Label>
						<div class="flex items-center gap-2" dir="ltr">
							<Input
								id="local"
								autofocus
								autocapitalize="none"
								spellcheck={false}
								placeholder={t("admin.mailboxes.create.local")}
								value={local()}
								onInput={(event) => setLocal(event.currentTarget.value)}
							/>
							<span class="text-neutral-500">@</span>
							<Select
								aria-label={t("admin.mailboxes.create.domain")}
								value={domain()}
								onChange={(event) => setDomain(event.currentTarget.value)}
							>
								<For each={props.domains}>
									{(name) => (
										<option value={name} selected={name === domain()}>
											{name}
										</option>
									)}
								</For>
							</Select>
						</div>
					</div>
					<div class="space-y-1.5">
						<Label for="new-password">
							{t("admin.mailboxes.create.password")}
						</Label>
						<PasswordField
							id="new-password"
							value={password()}
							onChange={setPassword}
						/>
					</div>
					<Show when={props.canQuota(domain())}>
						<div class="space-y-1.5">
							<Label for="quota">{t("admin.mailboxes.create.quota")}</Label>
							<Input
								id="quota"
								placeholder={t("admin.mailboxes.create.quotaPlaceholder")}
								value={quota()}
								onInput={(event) => setQuota(event.currentTarget.value)}
							/>
						</div>
					</Show>
					<ErrorNotice message={error()} class="mb-0" />
					<DialogFooter>
						<Button variant="outline" onClick={() => props.onOpenChange(false)}>
							{t("admin.common.cancel")}
						</Button>
						<Button
							type="submit"
							disabled={busy() || !local().trim() || !domain()}
						>
							{busy()
								? t("admin.mailboxes.create.submitting")
								: t("admin.mailboxes.create.submit")}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

function domainOf(address: string): string {
	return address.slice(address.lastIndexOf("@") + 1).toLowerCase();
}

function EditMailboxDialog(props: {
	mailbox: Mailbox | null;
	/** Whether the caller may change settings / quota / the password here. */
	canUpdate: boolean;
	canQuota: boolean;
	canReset: boolean;
	onOpenChange: (open: boolean) => void;
	onSaved: () => Promise<void>;
}) {
	const { t } = useLanguage();
	const [displayName, setDisplayName] = createSignal("");
	const [forwardTo, setForwardTo] = createSignal("");
	const [quota, setQuota] = createSignal("");
	const [active, setActive] = createSignal(true);
	const [password, setPassword] = createSignal("");
	const [error, setError] = createSignal<string | null>(null);
	const [busy, setBusy] = createSignal(false);

	createEffect(() => {
		const mailbox = props.mailbox;
		if (!mailbox) return;
		setDisplayName(mailbox.display_name ?? "");
		setForwardTo(mailbox.forward_to ?? "");
		setQuota(quotaInput(mailbox.quota_bytes));
		setActive(mailbox.active);
		setPassword("");
		setError(null);
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const mailbox = props.mailbox;
		if (!mailbox) return;
		const quotaBytes = parseQuota(quota());
		if (props.canQuota && quotaBytes === null)
			return setError(t("admin.mailboxes.error.quota"));
		if (forwardTo().trim() && !isEmailAddress(forwardTo()))
			return setError(t("admin.mailboxes.error.forward"));
		if (password() && password().length < 8)
			return setError(t("admin.mailboxes.error.password"));

		// Send only what changed.
		const patch: MailboxUpdate = {};
		if (props.canUpdate) {
			const name = displayName().trim() || null;
			if (name !== (mailbox.display_name ?? null)) patch.display_name = name;
			const forward = forwardTo().trim() || null;
			if (forward !== (mailbox.forward_to ?? null)) patch.forward_to = forward;
			if (active() !== mailbox.active) patch.active = active();
		}
		if (
			props.canQuota &&
			quotaBytes !== null &&
			quotaBytes !== mailbox.quota_bytes
		)
			patch.quota_bytes = quotaBytes;
		if (props.canReset && password()) patch.password = password();
		if (Object.keys(patch).length === 0) {
			props.onOpenChange(false);
			return;
		}
		setBusy(true);
		setError(null);
		try {
			await api.mailboxes.update(mailbox.address, patch);
			await props.onSaved();
			props.onOpenChange(false);
		} catch (err) {
			setError(errorMessage(err, t));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open={props.mailbox !== null} onOpenChange={props.onOpenChange}>
			<DialogContent>
				<DialogTitle>{t("admin.mailboxes.edit.title")}</DialogTitle>
				<DialogDescription class="font-mono">
					<span dir="ltr">{props.mailbox?.address}</span>
				</DialogDescription>
				<form onSubmit={submit} class="mt-5 space-y-4">
					<fieldset disabled={!props.canUpdate} class="space-y-4">
						<div class="space-y-1.5">
							<Label for="display-name">
								{t("admin.mailboxes.edit.displayName")}
							</Label>
							<Input
								id="display-name"
								value={displayName()}
								onInput={(event) => setDisplayName(event.currentTarget.value)}
							/>
						</div>
						<div class="space-y-1.5">
							<Label for="forward-to">
								{t("admin.mailboxes.edit.forwardTo")}
							</Label>
							<Input
								id="forward-to"
								type="email"
								placeholder={t("admin.mailboxes.edit.forwardPlaceholder")}
								value={forwardTo()}
								onInput={(event) => setForwardTo(event.currentTarget.value)}
							/>
						</div>
						<label class="flex items-center gap-2 text-sm">
							<input
								type="checkbox"
								class="h-4 w-4 accent-blue-600"
								checked={active()}
								onChange={(event) => setActive(event.currentTarget.checked)}
							/>
							{t("admin.mailboxes.edit.activeLabel")}
						</label>
					</fieldset>
					<Show when={props.canQuota}>
						<div class="space-y-1.5">
							<Label for="edit-quota">{t("admin.mailboxes.edit.quota")}</Label>
							<Input
								id="edit-quota"
								placeholder={t("admin.mailboxes.create.quotaPlaceholder")}
								value={quota()}
								onInput={(event) => setQuota(event.currentTarget.value)}
							/>
							<p class="text-xs text-neutral-500">
								{t("admin.mailboxes.edit.quotaHint", {
									used: formatBytes(props.mailbox?.used_bytes ?? 0),
								})}
							</p>
						</div>
					</Show>
					<Show when={props.canReset}>
						<div class="space-y-1.5">
							<Label for="reset-password">
								{t("admin.mailboxes.edit.newPassword")}
							</Label>
							<PasswordField
								id="reset-password"
								value={password()}
								onChange={setPassword}
								placeholder={t("admin.mailboxes.edit.passwordPlaceholder")}
							/>
						</div>
					</Show>
					<ErrorNotice message={error()} class="mb-0" />
					<DialogFooter>
						<Button variant="outline" onClick={() => props.onOpenChange(false)}>
							{t("admin.common.cancel")}
						</Button>
						<Button
							type="submit"
							disabled={
								busy() || !(props.canUpdate || props.canReset || props.canQuota)
							}
						>
							{busy() ? t("admin.common.saving") : t("admin.common.save")}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

export default function MailboxesPage() {
	const { t } = useLanguage();
	const fmt = useFormat();
	const [params, setParams] = useSearchParams();
	const [search, setSearch] = createSignal("");
	const [creating, setCreating] = createSignal(false);
	const [editing, setEditing] = createSignal<Mailbox | null>(null);
	const [deleting, setDeleting] = createSignal<Mailbox | null>(null);

	// ?domain= arrives from the domains page and follows the filter.
	const domain = () => (typeof params.domain === "string" ? params.domain : "");

	const me = useAdmin();
	// The domain list needs domains.read; without it, fall back to the domains
	// the mailbox permission names (or the ones the mailboxes show).
	const domains = createLoader(async () =>
		can(me, "domains.read") ? api.domains.list() : [],
	);
	const mailboxes = createLoader(() =>
		api.mailboxes.list(domain() || undefined),
	);

	const visible = createMemo(() => {
		const needle = search().trim().toLowerCase();
		const rows = mailboxes.data() ?? [];
		if (!needle) return rows;
		return rows.filter(
			(row) =>
				row.address.includes(needle) ||
				(row.display_name ?? "").toLowerCase().includes(needle),
		);
	});

	const domainNames = () => {
		const names = new Set((domains.data() ?? []).map((row) => row.name));
		for (const name of domainsFor(me, "mailboxes.create") ?? [])
			names.add(name);
		for (const name of domainsFor(me, "mailboxes.read") ?? []) names.add(name);
		for (const row of mailboxes.data() ?? [])
			names.add(row.address.slice(row.address.lastIndexOf("@") + 1));
		return [...names].sort();
	};
	// A domain that already holds its maximum of mailboxes cannot take another.
	const isFull = (name: string) => {
		const row = (domains.data() ?? []).find((item) => item.name === name);
		return (
			!!row && row.max_mailboxes > 0 && row.mailbox_count >= row.max_mailboxes
		);
	};
	const creatableAll = () => {
		const scope = domainsFor(me, "mailboxes.create");
		return scope === null ? domainNames() : scope;
	};
	const creatable = () => creatableAll().filter((name) => !isFull(name));
	// The quota and mailbox room left in the domains in view.
	const summaries = () =>
		(domains.data() ?? []).filter(
			(row) =>
				(!domain() || row.name === domain()) &&
				(row.quota_bytes > 0 || row.max_mailboxes > 0),
		);

	return (
		<>
			<PageHeader
				title={t("admin.mailboxes.title")}
				description={t("admin.mailboxes.description")}
				actions={
					<Show when={can(me, "mailboxes.create")}>
						<Button
							onClick={() => setCreating(true)}
							disabled={!creatable().length}
						>
							<Plus class="h-4 w-4" />
							{t("admin.mailboxes.new")}
						</Button>
						<Show when={creatableAll().length > 0 && !creatable().length}>
							<p class="mt-1 text-xs text-amber-700">
								{t("admin.mailboxes.limitReached")}
							</p>
						</Show>
					</Show>
				}
			/>
			<Show when={summaries().length}>
				<ul class="mb-4 space-y-1 text-sm text-neutral-600">
					<For each={summaries()}>
						{(row) => (
							<li>
								<span class="font-medium text-neutral-800" dir="ltr">
									{row.name}
								</span>
								{": "}
								<Show when={row.quota_bytes > 0}>
									{t("admin.mailboxes.summary.quota", {
										given: formatBytes(row.allocated_bytes),
										quota: formatBytes(row.quota_bytes),
										left: formatBytes(
											Math.max(0, row.quota_bytes - row.allocated_bytes),
										),
									})}
								</Show>
								<Show when={row.quota_bytes > 0 && row.max_mailboxes > 0}>
									{" · "}
								</Show>
								<Show when={row.max_mailboxes > 0}>
									{t("admin.mailboxes.summary.count", {
										count: String(row.mailbox_count),
										max: String(row.max_mailboxes),
									})}
								</Show>
							</li>
						)}
					</For>
				</ul>
			</Show>
			<div class="mb-4 flex flex-wrap gap-2">
				<Select
					aria-label={t("admin.mailboxes.filterDomain")}
					value={domain()}
					onChange={(event) =>
						setParams({ domain: event.currentTarget.value || undefined })
					}
				>
					<option value="" selected={domain() === ""}>
						{t("admin.mailboxes.allDomains")}
					</option>
					<For each={domainNames()}>
						{(name) => (
							<option value={name} selected={name === domain()}>
								{name}
							</option>
						)}
					</For>
				</Select>
				<Input
					class="max-w-xs"
					placeholder={t("admin.mailboxes.search")}
					value={search()}
					onInput={(event) => setSearch(event.currentTarget.value)}
				/>
			</div>
			<ErrorNotice message={mailboxes.error() ?? domains.error()} />
			<Card>
				<Show
					when={mailboxes.data()}
					fallback={
						<Show when={mailboxes.loading()}>
							<Loading />
						</Show>
					}
				>
					<Show
						when={visible().length}
						fallback={
							<Empty>
								{search()
									? t("admin.mailboxes.noMatch")
									: t("admin.mailboxes.empty")}
							</Empty>
						}
					>
						<Table>
							<thead>
								<tr>
									<Th>{t("admin.mailboxes.col.address")}</Th>
									<Th>{t("admin.common.status")}</Th>
									<Th>{t("admin.mailboxes.col.storage")}</Th>
									<Th>{t("admin.mailboxes.col.forwarding")}</Th>
									<Th>{t("admin.common.created")}</Th>
									<Th class="text-end">{t("admin.common.actions")}</Th>
								</tr>
							</thead>
							<tbody>
								<For each={visible()}>
									{(mailbox) => (
										<tr>
											<Td>
												<p class="font-medium text-neutral-900" dir="ltr">
													{mailbox.address}
												</p>
												<Show when={mailbox.display_name}>
													<p class="text-xs text-neutral-500">
														{mailbox.display_name}
													</p>
												</Show>
											</Td>
											<Td>
												<Show
													when={mailbox.active}
													fallback={
														<Badge tone="red">
															{t("admin.common.disabled")}
														</Badge>
													}
												>
													<Badge tone="green">{t("admin.common.active")}</Badge>
												</Show>
											</Td>
											<Td>
												<UsageMeter
													used={mailbox.used_bytes}
													quota={mailbox.quota_bytes}
												/>
											</Td>
											<Td class="text-neutral-600">
												{mailbox.forward_to ?? "—"}
											</Td>
											<Td class="text-neutral-500">
												{fmt.dateTime(mailbox.created_at)}
											</Td>
											<Td class="text-end">
												<div class="flex justify-end gap-1">
													<Show
														when={
															canIn(
																me,
																"mailboxes.update",
																domainOf(mailbox.address),
															) ||
															canIn(
																me,
																"mailboxes.quota",
																domainOf(mailbox.address),
															) ||
															canIn(
																me,
																"mailboxes.reset_password",
																domainOf(mailbox.address),
															)
														}
													>
														<Button
															variant="ghost"
															size="icon"
															aria-label={t("admin.mailboxes.editLabel", {
																address: mailbox.address,
															})}
															onClick={() => setEditing(mailbox)}
														>
															<Pencil class="h-4 w-4" />
														</Button>
													</Show>
													<Show
														when={canIn(
															me,
															"mailboxes.delete",
															domainOf(mailbox.address),
														)}
													>
														<Button
															variant="ghost"
															size="icon"
															aria-label={t("admin.mailboxes.deleteLabel", {
																address: mailbox.address,
															})}
															onClick={() => setDeleting(mailbox)}
														>
															<Trash2 class="h-4 w-4 text-red-600" />
														</Button>
													</Show>
												</div>
											</Td>
										</tr>
									)}
								</For>
							</tbody>
						</Table>
					</Show>
				</Show>
			</Card>

			<CreateMailboxDialog
				canQuota={(name) => canIn(me, "mailboxes.quota", name)}
				open={creating()}
				onOpenChange={setCreating}
				domains={creatable()}
				defaultDomain={domain()}
				onCreated={mailboxes.reload}
			/>
			<EditMailboxDialog
				mailbox={editing()}
				canUpdate={
					editing() !== null &&
					canIn(me, "mailboxes.update", domainOf(editing()?.address ?? ""))
				}
				canQuota={
					editing() !== null &&
					canIn(me, "mailboxes.quota", domainOf(editing()?.address ?? ""))
				}
				canReset={
					editing() !== null &&
					canIn(
						me,
						"mailboxes.reset_password",
						domainOf(editing()?.address ?? ""),
					)
				}
				onOpenChange={(open) => !open && setEditing(null)}
				onSaved={mailboxes.reload}
			/>
			<ConfirmDialog
				open={deleting() !== null}
				onOpenChange={(open) => !open && setDeleting(null)}
				title={t("admin.mailboxes.deleteTitle", {
					address: deleting()?.address,
				})}
				description={t("admin.mailboxes.deleteBody")}
				confirmLabel={t("admin.mailboxes.deleteConfirm")}
				confirmText={deleting()?.address}
				onConfirm={async () => {
					const mailbox = deleting();
					if (!mailbox) return;
					await api.mailboxes.remove(mailbox.address);
					await mailboxes.reload();
				}}
			/>
		</>
	);
}
