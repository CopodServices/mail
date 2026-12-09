import { createMemo, Show } from "solid-js";
import { useAdmin } from "@/components/admin/admin-shell";
import { Input } from "@/components/admin/ui/input";
import { Label } from "@/components/admin/ui/label";
import { useLanguage } from "@/components/language-provider";
import { domainsFor } from "@/lib/admin/access";

/** The domains typed into a comma, space or newline separated field. */
export function parseDomains(value: string): string[] {
	return [
		...new Set(
			value
				.split(/[\s,;]+/)
				.map((part) => part.trim().toLowerCase())
				.filter(Boolean),
		),
	];
}

/**
 * "All domains" or a list of domains, for a grant or an API key. All domains is
 * offered only to someone who holds `permission` everywhere; the server
 * checks the same rule.
 */
export function ScopeFields(props: {
	idPrefix: string;
	permission: string;
	all: boolean;
	onAll: (value: boolean) => void;
	domains: string;
	onDomains: (value: string) => void;
}) {
	const { t } = useLanguage();
	const me = useAdmin();
	const mayAll = createMemo(() => domainsFor(me, props.permission) === null);
	const own = createMemo(() => domainsFor(me, props.permission) ?? []);
	return (
		<div class="space-y-2">
			<Show when={mayAll()}>
				<label class="flex items-center gap-2 text-sm text-neutral-800">
					<input
						type="checkbox"
						checked={props.all}
						onChange={(event) => props.onAll(event.currentTarget.checked)}
					/>
					{t("admin.scope.all")}
				</label>
			</Show>
			<Show when={!props.all || !mayAll()}>
				<div class="space-y-1.5">
					<Label for={`${props.idPrefix}-domains`}>
						{t("admin.scope.domains")}
					</Label>
					<Input
						id={`${props.idPrefix}-domains`}
						autocapitalize="none"
						spellcheck={false}
						placeholder={own()[0] ?? "a.test, b.test"}
						value={props.domains}
						onInput={(event) => props.onDomains(event.currentTarget.value)}
					/>
					<p class="text-xs text-neutral-500">
						{mayAll()
							? t("admin.scope.domainsHint")
							: t("admin.scope.ownHint", { domains: own().join(", ") })}
					</p>
				</div>
			</Show>
		</div>
	);
}

/** A readable scope: "All domains" or the listed ones. */
export function ScopeText(props: { all: boolean; domains: string[] }) {
	const { t } = useLanguage();
	return (
		<>{props.all ? t("admin.scope.all") : props.domains.join(", ") || "—"}</>
	);
}
