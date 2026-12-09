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
import { Input, Select } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createLoader } from "@/hooks/use-resource";
import { api, errorMessage } from "@/lib/api/client";
import type { Mailbox, MailboxUpdate } from "@/lib/api/types";
import {
	formatBytes,
	generatePassword,
	isEmailAddress,
	parseQuota,
	quotaInput,
	quotaPercent,
} from "@/lib/format";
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
						? t("mailboxes.ofQuota", { quota: formatBytes(props.quota) })
						: t("mailboxes.unlimited")}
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
				{t("common.generate")}
			</Button>
		</div>
	);
}

function CreateMailboxDialog(props: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	domains: string[];
	defaultDomain: string;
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
		if (!isEmailAddress(address)) return setError(t("mailboxes.error.address"));
		if (password().length < 8) return setError(t("mailboxes.error.password"));
		if (quotaBytes === null) return setError(t("mailboxes.error.quota"));
		setBusy(true);
		setError(null);
		try {
			await api.mailboxes.create({
				address,
				password: password(),
				quota_bytes: quotaBytes,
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
				<DialogTitle>{t("mailboxes.create.title")}</DialogTitle>
				<DialogDescription>
					{t("mailboxes.create.description")}
				</DialogDescription>
				<form onSubmit={submit} class="mt-5 space-y-4">
					<div class="space-y-1.5">
						<Label for="local">{t("mailboxes.create.address")}</Label>
						<div class="flex items-center gap-2" dir="ltr">
							<Input
								id="local"
								autofocus
								autocapitalize="none"
								spellcheck={false}
								placeholder={t("mailboxes.create.local")}
								value={local()}
								onInput={(event) => setLocal(event.currentTarget.value)}
							/>
							<span class="text-neutral-500">@</span>
							<Select
								aria-label={t("mailboxes.create.domain")}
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
						<Label for="new-password">{t("mailboxes.create.password")}</Label>
						<PasswordField
							id="new-password"
							value={password()}
							onChange={setPassword}
						/>
					</div>
					<div class="space-y-1.5">
						<Label for="quota">{t("mailboxes.create.quota")}</Label>
						<Input
							id="quota"
							placeholder={t("mailboxes.create.quotaPlaceholder")}
							value={quota()}
							onInput={(event) => setQuota(event.currentTarget.value)}
						/>
					</div>
					<ErrorNotice message={error()} class="mb-0" />
					<DialogFooter>
						<Button variant="outline" onClick={() => props.onOpenChange(false)}>
							{t("common.cancel")}
						</Button>
						<Button
							type="submit"
							disabled={busy() || !local().trim() || !domain()}
						>
							{busy()
								? t("mailboxes.create.submitting")
								: t("mailboxes.create.submit")}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

function EditMailboxDialog(props: {
	mailbox: Mailbox | null;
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
		if (quotaBytes === null) return setError(t("mailboxes.error.quota"));
		if (forwardTo().trim() && !isEmailAddress(forwardTo()))
			return setError(t("mailboxes.error.forward"));
		if (password() && password().length < 8)
			return setError(t("mailboxes.error.password"));

		// Send only what changed.
		const patch: MailboxUpdate = {};
		const name = displayName().trim() || null;
		if (name !== (mailbox.display_name ?? null)) patch.display_name = name;
		const forward = forwardTo().trim() || null;
		if (forward !== (mailbox.forward_to ?? null)) patch.forward_to = forward;
		if (quotaBytes !== mailbox.quota_bytes) patch.quota_bytes = quotaBytes;
		if (active() !== mailbox.active) patch.active = active();
		if (password()) patch.password = password();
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
				<DialogTitle>{t("mailboxes.edit.title")}</DialogTitle>
				<DialogDescription class="font-mono">
					<span dir="ltr">{props.mailbox?.address}</span>
				</DialogDescription>
				<form onSubmit={submit} class="mt-5 space-y-4">
					<div class="space-y-1.5">
						<Label for="display-name">{t("mailboxes.edit.displayName")}</Label>
						<Input
							id="display-name"
							value={displayName()}
							onInput={(event) => setDisplayName(event.currentTarget.value)}
						/>
					</div>
					<div class="space-y-1.5">
						<Label for="forward-to">{t("mailboxes.edit.forwardTo")}</Label>
						<Input
							id="forward-to"
							type="email"
							placeholder={t("mailboxes.edit.forwardPlaceholder")}
							value={forwardTo()}
							onInput={(event) => setForwardTo(event.currentTarget.value)}
						/>
					</div>
					<div class="space-y-1.5">
						<Label for="edit-quota">{t("mailboxes.edit.quota")}</Label>
						<Input
							id="edit-quota"
							placeholder={t("mailboxes.create.quotaPlaceholder")}
							value={quota()}
							onInput={(event) => setQuota(event.currentTarget.value)}
						/>
						<p class="text-xs text-neutral-500">
							{t("mailboxes.edit.quotaHint", {
								used: formatBytes(props.mailbox?.used_bytes ?? 0),
							})}
						</p>
					</div>
					<div class="space-y-1.5">
						<Label for="reset-password">
							{t("mailboxes.edit.newPassword")}
						</Label>
						<PasswordField
							id="reset-password"
							value={password()}
							onChange={setPassword}
							placeholder={t("mailboxes.edit.passwordPlaceholder")}
						/>
					</div>
					<label class="flex items-center gap-2 text-sm">
						<input
							type="checkbox"
							class="h-4 w-4 accent-blue-600"
							checked={active()}
							onChange={(event) => setActive(event.currentTarget.checked)}
						/>
						{t("mailboxes.edit.activeLabel")}
					</label>
					<ErrorNotice message={error()} class="mb-0" />
					<DialogFooter>
						<Button variant="outline" onClick={() => props.onOpenChange(false)}>
							{t("common.cancel")}
						</Button>
						<Button type="submit" disabled={busy()}>
							{busy() ? t("common.saving") : t("common.save")}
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

	const domains = createLoader(() => api.domains.list());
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

	const domainNames = () => (domains.data() ?? []).map((row) => row.name);

	return (
		<>
			<PageHeader
				title={t("mailboxes.title")}
				description={t("mailboxes.description")}
				actions={
					<Button
						onClick={() => setCreating(true)}
						disabled={!domainNames().length}
					>
						<Plus class="h-4 w-4" />
						{t("mailboxes.new")}
					</Button>
				}
			/>
			<div class="mb-4 flex flex-wrap gap-2">
				<Select
					aria-label={t("mailboxes.filterDomain")}
					value={domain()}
					onChange={(event) =>
						setParams({ domain: event.currentTarget.value || undefined })
					}
				>
					<option value="" selected={domain() === ""}>
						{t("mailboxes.allDomains")}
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
					placeholder={t("mailboxes.search")}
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
								{search() ? t("mailboxes.noMatch") : t("mailboxes.empty")}
							</Empty>
						}
					>
						<Table>
							<thead>
								<tr>
									<Th>{t("mailboxes.col.address")}</Th>
									<Th>{t("common.status")}</Th>
									<Th>{t("mailboxes.col.storage")}</Th>
									<Th>{t("mailboxes.col.forwarding")}</Th>
									<Th>{t("common.created")}</Th>
									<Th class="text-end">{t("common.actions")}</Th>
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
														<Badge tone="red">{t("common.disabled")}</Badge>
													}
												>
													<Badge tone="green">{t("common.active")}</Badge>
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
													<Button
														variant="ghost"
														size="icon"
														aria-label={t("mailboxes.editLabel", {
															address: mailbox.address,
														})}
														onClick={() => setEditing(mailbox)}
													>
														<Pencil class="h-4 w-4" />
													</Button>
													<Button
														variant="ghost"
														size="icon"
														aria-label={t("mailboxes.deleteLabel", {
															address: mailbox.address,
														})}
														onClick={() => setDeleting(mailbox)}
													>
														<Trash2 class="h-4 w-4 text-red-600" />
													</Button>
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
				open={creating()}
				onOpenChange={setCreating}
				domains={domainNames()}
				defaultDomain={domain()}
				onCreated={mailboxes.reload}
			/>
			<EditMailboxDialog
				mailbox={editing()}
				onOpenChange={(open) => !open && setEditing(null)}
				onSaved={mailboxes.reload}
			/>
			<ConfirmDialog
				open={deleting() !== null}
				onOpenChange={(open) => !open && setDeleting(null)}
				title={t("mailboxes.deleteTitle", { address: deleting()?.address })}
				description={t("mailboxes.deleteBody")}
				confirmLabel={t("mailboxes.deleteConfirm")}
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
