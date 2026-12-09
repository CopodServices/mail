"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
	Empty,
	ErrorNotice,
	Loading,
	PageHeader,
	Table,
	Td,
	Th,
} from "@/components/page";
import { Badge, type Tone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { api } from "@/lib/api/client";
import type { AuditEntry } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";

const ACTIONS = [
	{ value: "", label: "All actions" },
	{ value: "session.", label: "Sign-ins" },
	{ value: "domain.", label: "Domains" },
	{ value: "mailbox.", label: "Mailboxes" },
	{ value: "queue.", label: "Queue" },
	{ value: "user.", label: "Admins" },
];

function tone(action: string): Tone {
	if (action.endsWith(".delete") || action.endsWith("_failed")) return "red";
	if (action.endsWith(".create")) return "green";
	if (action.startsWith("session.")) return "neutral";
	return "blue";
}

function describe(detail: AuditEntry["detail"]): string {
	if (!detail) return "";
	return Object.entries(detail)
		.filter(([, value]) => value !== null && value !== undefined)
		.map(
			([key, value]) =>
				`${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`,
		)
		.join(", ");
}

export default function AuditPage() {
	const [action, setAction] = useState("");
	const [actor, setActor] = useState("");
	const [target, setTarget] = useState("");
	const [applied, setApplied] = useState({ actor: "", q: "" });
	const [entries, setEntries] = useState<AuditEntry[]>([]);
	const [cursor, setCursor] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(
		async (after: string | null) => {
			setLoading(true);
			try {
				const page = await api.audit.list({
					action,
					...applied,
					cursor: after,
				});
				setEntries((current) =>
					after ? [...current, ...page.items] : page.items,
				);
				setCursor(page.nextCursor);
				setError(null);
			} catch (err) {
				setError(err instanceof Error ? err.message : String(err));
			} finally {
				setLoading(false);
			}
		},
		[action, applied],
	);

	useEffect(() => {
		void load(null);
	}, [load]);

	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setApplied({ actor: actor.trim(), q: target.trim() });
	}

	return (
		<>
			<PageHeader
				title="Audit log"
				description="Every change made through this panel, and every sign-in, newest first."
			/>
			<form onSubmit={submit} className="mb-4 flex flex-wrap gap-2">
				<Select
					aria-label="Action"
					value={action}
					onChange={(event) => setAction(event.target.value)}
				>
					{ACTIONS.map((item) => (
						<option key={item.value} value={item.value}>
							{item.label}
						</option>
					))}
				</Select>
				<Input
					className="w-44"
					placeholder="Admin username"
					value={actor}
					onChange={(event) => setActor(event.target.value)}
				/>
				<Input
					className="w-56"
					placeholder="Target contains…"
					value={target}
					onChange={(event) => setTarget(event.target.value)}
				/>
				<Button type="submit" variant="outline">
					Filter
				</Button>
			</form>
			<ErrorNotice message={error} />
			<Card>
				{loading && !entries.length ? (
					<Loading />
				) : !entries.length ? (
					<Empty>No entries.</Empty>
				) : (
					<Table>
						<thead>
							<tr>
								<Th>When</Th>
								<Th>Admin</Th>
								<Th>Action</Th>
								<Th>Target</Th>
								<Th>Detail</Th>
								<Th>Address</Th>
							</tr>
						</thead>
						<tbody>
							{entries.map((entry) => (
								<tr key={entry.id}>
									<Td className="whitespace-nowrap text-neutral-500">
										{formatDateTime(entry.created_at)}
									</Td>
									<Td className="font-medium">{entry.actor}</Td>
									<Td>
										<Badge tone={tone(entry.action)}>{entry.action}</Badge>
									</Td>
									<Td className="font-mono text-xs">{entry.target}</Td>
									<Td className="max-w-xs truncate text-xs text-neutral-600">
										<span title={describe(entry.detail)}>
											{describe(entry.detail) || "—"}
										</span>
									</Td>
									<Td className="font-mono text-xs text-neutral-500">
										{entry.ip ?? "—"}
									</Td>
								</tr>
							))}
						</tbody>
					</Table>
				)}
				{cursor ? (
					<div className="border-t border-neutral-100 p-3 text-center">
						<Button
							variant="outline"
							disabled={loading}
							onClick={() => void load(cursor)}
						>
							{loading ? "Loading…" : "Load more"}
						</Button>
					</div>
				) : null}
			</Card>
		</>
	);
}
