"use client";

import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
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
import { Input } from "@/components/ui/input";
import { useResource } from "@/hooks/use-resource";
import { api } from "@/lib/api/client";
import type { Domain } from "@/lib/api/types";
import { formatDateTime, isDomainName } from "@/lib/format";

export default function DomainsPage() {
	const {
		data: domains,
		error,
		loading,
		reload,
	} = useResource(() => api.domains.list());
	const [name, setName] = useState("");
	const [busy, setBusy] = useState(false);
	const [actionError, setActionError] = useState<string | null>(null);
	const [toggling, setToggling] = useState<Domain | null>(null);
	const [deleting, setDeleting] = useState<Domain | null>(null);

	async function create(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const value = name.trim().toLowerCase();
		if (!isDomainName(value)) {
			setActionError("Enter a domain name such as example.com");
			return;
		}
		setBusy(true);
		setActionError(null);
		try {
			await api.domains.create(value);
			setName("");
			await reload();
		} catch (err) {
			setActionError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	}

	return (
		<>
			<PageHeader
				title="Domains"
				description="The domains this server receives and sends mail for. Disabling one stops its mail; deleting it removes every mailbox and message in it."
			/>
			<Card className="mb-6 p-4">
				<form onSubmit={create} className="flex flex-wrap items-center gap-2">
					<Input
						placeholder="example.com"
						value={name}
						onChange={(event) => setName(event.target.value)}
						className="max-w-xs"
						aria-label="New domain"
					/>
					<Button type="submit" disabled={busy || !name.trim()}>
						<Plus className="h-4 w-4" />
						Add domain
					</Button>
				</form>
				<p className="mt-2 text-xs text-neutral-500">
					Publish the DNS records your relay provider asks for (MX, SPF, DKIM,
					DMARC) before the domain goes live.
				</p>
			</Card>
			<ErrorNotice message={actionError ?? error} />
			<Card>
				{loading && !domains ? (
					<Loading />
				) : !domains?.length ? (
					<Empty>No domains yet.</Empty>
				) : (
					<Table>
						<thead>
							<tr>
								<Th>Domain</Th>
								<Th>Status</Th>
								<Th>Mailboxes</Th>
								<Th>Added</Th>
								<Th className="text-right">Actions</Th>
							</tr>
						</thead>
						<tbody>
							{domains.map((domain) => (
								<tr key={domain.id}>
									<Td className="font-medium text-neutral-900">
										{domain.name}
									</Td>
									<Td>
										{domain.active ? (
											<Badge tone="green">Active</Badge>
										) : (
											<Badge tone="red">Disabled</Badge>
										)}
									</Td>
									<Td>
										<Link
											className="text-blue-700 hover:underline"
											href={`/mailboxes/?domain=${encodeURIComponent(domain.name)}`}
										>
											{domain.mailbox_count}
										</Link>
									</Td>
									<Td className="text-neutral-500">
										{formatDateTime(domain.created_at)}
									</Td>
									<Td className="text-right">
										<div className="flex justify-end gap-1">
											<Button
												variant="outline"
												size="sm"
												onClick={() => setToggling(domain)}
											>
												{domain.active ? "Disable" : "Enable"}
											</Button>
											<Button
												variant="ghost"
												size="icon"
												aria-label={`Delete ${domain.name}`}
												onClick={() => setDeleting(domain)}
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

			<ConfirmDialog
				open={toggling !== null}
				onOpenChange={(open) => !open && setToggling(null)}
				title={
					toggling?.active
						? `Disable ${toggling?.name}?`
						: `Enable ${toggling?.name}?`
				}
				description={
					toggling?.active
						? "Its mailboxes stop receiving and sending mail until it is enabled again. Nothing is deleted."
						: "Its mailboxes start receiving and sending mail again."
				}
				confirmLabel={toggling?.active ? "Disable" : "Enable"}
				destructive={Boolean(toggling?.active)}
				onConfirm={async () => {
					if (!toggling) return;
					await api.domains.setActive(toggling.name, !toggling.active);
					await reload();
				}}
			/>
			<ConfirmDialog
				open={deleting !== null}
				onOpenChange={(open) => !open && setDeleting(null)}
				title={`Delete ${deleting?.name}?`}
				description={
					<>
						This deletes the domain, its {deleting?.mailbox_count ?? 0}{" "}
						mailbox(es) and all of their mail. It cannot be undone.
					</>
				}
				confirmLabel="Delete domain"
				confirmText={deleting?.name}
				onConfirm={async () => {
					if (!deleting) return;
					await api.domains.remove(deleting.name);
					await reload();
				}}
			/>
		</>
	);
}
