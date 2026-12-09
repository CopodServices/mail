"use client";

import { AlertCircle, Loader2 } from "lucide-react";
import type * as React from "react";
import { cn } from "@/lib/utils";

export function PageHeader({
	title,
	description,
	actions,
}: {
	title: string;
	description?: React.ReactNode;
	actions?: React.ReactNode;
}) {
	return (
		<div className="mb-6 flex flex-wrap items-end justify-between gap-4">
			<div>
				<h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
					{title}
				</h1>
				{description ? (
					<p className="mt-1 text-sm text-neutral-500">{description}</p>
				) : null}
			</div>
			{actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
		</div>
	);
}

export function ErrorNotice({
	message,
	className,
}: {
	message: string | null;
	className?: string;
}) {
	if (!message) return null;
	return (
		<div
			role="alert"
			className={cn(
				"mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800",
				className,
			)}
		>
			<AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
			<span>{message}</span>
		</div>
	);
}

export function Loading({ label = "Loading…" }: { label?: string }) {
	return (
		<div className="flex items-center gap-2 px-4 py-10 text-sm text-neutral-500">
			<Loader2 className="h-4 w-4 animate-spin" />
			{label}
		</div>
	);
}

export function Empty({ children }: { children: React.ReactNode }) {
	return (
		<div className="px-4 py-12 text-center text-sm text-neutral-500">
			{children}
		</div>
	);
}

/** A table with the panel's styling; cells use Th and Td. */
export function Table({ children }: { children: React.ReactNode }) {
	return (
		<div className="overflow-x-auto">
			<table className="w-full text-left text-sm">{children}</table>
		</div>
	);
}

export function Th({
	children,
	className,
}: {
	children?: React.ReactNode;
	className?: string;
}) {
	return (
		<th
			className={cn(
				"border-b border-neutral-200 bg-neutral-50/60 px-4 py-2.5 text-xs font-medium uppercase tracking-wide text-neutral-500",
				className,
			)}
		>
			{children}
		</th>
	);
}

export function Td({
	children,
	className,
	colSpan,
}: {
	children?: React.ReactNode;
	className?: string;
	colSpan?: number;
}) {
	return (
		<td
			colSpan={colSpan}
			className={cn(
				"border-b border-neutral-100 px-4 py-3 align-middle",
				className,
			)}
		>
			{children}
		</td>
	);
}
