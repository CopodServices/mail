import { AlertCircle, Loader2 } from "lucide-solid";
import { type JSX, Show, splitProps } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { cn } from "@/lib/utils";

export function PageHeader(props: {
	title: string;
	description?: JSX.Element;
	actions?: JSX.Element;
}) {
	return (
		<div class="mb-6 flex flex-wrap items-end justify-between gap-4">
			<div>
				<h1 class="text-2xl font-semibold tracking-tight text-neutral-900">
					{props.title}
				</h1>
				<Show when={props.description}>
					<p class="mt-1 max-w-3xl text-sm text-neutral-500">
						{props.description}
					</p>
				</Show>
			</div>
			<Show when={props.actions}>
				<div class="flex flex-wrap gap-2">{props.actions}</div>
			</Show>
		</div>
	);
}

export function ErrorNotice(props: { message: string | null; class?: string }) {
	return (
		<Show when={props.message}>
			<div
				role="alert"
				class={cn(
					"mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800",
					props.class,
				)}
			>
				<AlertCircle class="mt-0.5 h-4 w-4 shrink-0" />
				<span>{props.message}</span>
			</div>
		</Show>
	);
}

export function Loading(props: { label?: string }) {
	const { t } = useLanguage();
	return (
		<div class="flex items-center gap-2 px-4 py-10 text-sm text-neutral-500">
			<Loader2 class="h-4 w-4 animate-spin" />
			{props.label ?? t("admin.common.loading")}
		</div>
	);
}

export function Empty(props: { children: JSX.Element }) {
	return (
		<div class="px-4 py-12 text-center text-sm text-neutral-500">
			{props.children}
		</div>
	);
}

/** A table with the panel's styling; cells use Th and Td. */
export function Table(props: { children: JSX.Element }) {
	return (
		<div class="overflow-x-auto">
			<table class="w-full text-start text-sm">{props.children}</table>
		</div>
	);
}

export function Th(props: JSX.ThHTMLAttributes<HTMLTableCellElement>) {
	const [local, rest] = splitProps(props, ["class"]);
	return (
		<th
			class={cn(
				"border-b border-neutral-200 bg-neutral-50/60 px-4 py-2.5 text-start text-xs font-medium uppercase tracking-wide text-neutral-500",
				local.class,
			)}
			{...rest}
		/>
	);
}

export function Td(props: JSX.TdHTMLAttributes<HTMLTableCellElement>) {
	const [local, rest] = splitProps(props, ["class"]);
	return (
		<td
			class={cn(
				"border-b border-neutral-100 px-4 py-3 align-middle",
				local.class,
			)}
			{...rest}
		/>
	);
}
