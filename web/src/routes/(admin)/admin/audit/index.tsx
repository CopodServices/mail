import { createEffect, createSignal, For, on, Show } from "solid-js";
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
import { Input, Select } from "@/components/admin/ui/input";
import { useFormat, useLanguage } from "@/components/language-provider";
import { Badge, type Tone } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { api, errorMessage } from "@/lib/admin/client";
import type { AuditEntry } from "@/lib/admin/types";

const ACTIONS = [
	["", "all"],
	["domain.", "domain"],
	["mailbox.", "mailbox"],
	["queue.", "queue"],
	["role.", "role"],
	["grant.", "grant"],
	["apikey.", "apikey"],
] as const;

function tone(action: string): Tone {
	if (action.endsWith(".delete") || action.endsWith("_failed")) return "red";
	if (action.endsWith(".create")) return "green";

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
	const { t } = useLanguage();
	const fmt = useFormat();
	const [action, setAction] = createSignal("");
	const [actor, setActor] = createSignal("");
	const [target, setTarget] = createSignal("");
	const [applied, setApplied] = createSignal({ actor: "", q: "" });
	const [entries, setEntries] = createSignal<AuditEntry[]>([]);
	const [cursor, setCursor] = createSignal<string | null>(null);
	const [loading, setLoading] = createSignal(true);
	const [error, setError] = createSignal<string | null>(null);

	let generation = 0;
	async function load(after: string | null) {
		const current = ++generation;
		setLoading(true);
		try {
			const page = await api.audit.list({
				action: action(),
				...applied(),
				cursor: after,
			});
			if (current !== generation) return;
			setEntries((rows) => (after ? [...rows, ...page.items] : page.items));
			setCursor(page.nextCursor);
			setError(null);
		} catch (err) {
			if (current !== generation) return;
			setError(errorMessage(err, t));
		} finally {
			if (current === generation) setLoading(false);
		}
	}

	createEffect(
		on([action, applied], () => {
			void load(null);
		}),
	);

	return (
		<>
			<PageHeader
				title={t("admin.audit.title")}
				description={t("admin.audit.description")}
			/>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					setApplied({ actor: actor().trim(), q: target().trim() });
				}}
				class="mb-4 flex flex-wrap gap-2"
			>
				<Select
					aria-label={t("admin.audit.col.action")}
					value={action()}
					onChange={(event) => setAction(event.currentTarget.value)}
				>
					<For each={ACTIONS}>
						{([value, label]) => (
							<option value={value} selected={value === action()}>
								{t(`admin.audit.action.${label}`)}
							</option>
						)}
					</For>
				</Select>
				<Input
					class="w-44"
					placeholder={t("admin.audit.actorPlaceholder")}
					value={actor()}
					onInput={(event) => setActor(event.currentTarget.value)}
				/>
				<Input
					class="w-56"
					placeholder={t("admin.audit.targetPlaceholder")}
					value={target()}
					onInput={(event) => setTarget(event.currentTarget.value)}
				/>
				<Button type="submit" variant="outline">
					{t("admin.common.filter")}
				</Button>
			</form>
			<ErrorNotice message={error()} />
			<Card>
				<Show
					when={entries().length}
					fallback={
						<Show
							when={loading()}
							fallback={<Empty>{t("admin.audit.empty")}</Empty>}
						>
							<Loading />
						</Show>
					}
				>
					<Table>
						<thead>
							<tr>
								<Th>{t("admin.audit.col.when")}</Th>
								<Th>{t("admin.audit.col.admin")}</Th>
								<Th>{t("admin.audit.col.action")}</Th>
								<Th>{t("admin.audit.col.target")}</Th>
								<Th>{t("admin.audit.col.detail")}</Th>
								<Th>{t("admin.audit.col.address")}</Th>
							</tr>
						</thead>
						<tbody>
							<For each={entries()}>
								{(entry) => (
									<tr>
										<Td class="whitespace-nowrap text-neutral-500">
											{fmt.dateTime(entry.created_at)}
										</Td>
										<Td class="font-medium">{entry.actor}</Td>
										<Td>
											<Badge tone={tone(entry.action)} dir="ltr">
												{entry.action}
											</Badge>
										</Td>
										<Td class="font-mono text-xs" dir="ltr">
											{entry.target}
										</Td>
										<Td class="max-w-xs truncate text-xs text-neutral-600">
											<span title={describe(entry.detail)} dir="ltr">
												{describe(entry.detail) || "—"}
											</span>
										</Td>
										<Td class="font-mono text-xs text-neutral-500" dir="ltr">
											{entry.ip ?? "—"}
										</Td>
									</tr>
								)}
							</For>
						</tbody>
					</Table>
				</Show>
				<Show when={cursor()}>
					{(next) => (
						<div class="border-t border-neutral-100 p-3 text-center">
							<Button
								variant="outline"
								disabled={loading()}
								onClick={() => void load(next())}
							>
								{loading()
									? t("admin.common.loading")
									: t("admin.common.loadMore")}
							</Button>
						</div>
					)}
				</Show>
			</Card>
		</>
	);
}
