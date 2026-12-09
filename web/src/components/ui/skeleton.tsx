import { splitProps } from "solid-js";
import { cn } from "@/lib/utils";
import type { SkeletonProps } from "./skeleton-types";

export function Skeleton(props: SkeletonProps) {
	const [local, rest] = splitProps(props, ["class"]);
	return (
		<div
			aria-hidden="true"
			class={cn("animate-pulse rounded-md bg-neutral-200/80", local.class)}
			{...rest}
		/>
	);
}
