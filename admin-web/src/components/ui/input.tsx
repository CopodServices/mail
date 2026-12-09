import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<
	HTMLInputElement,
	React.ComponentProps<"input">
>(({ className, type, ...props }, ref) => (
	<input
		type={type}
		className={cn(
			"flex h-9 w-full rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-sm placeholder:text-neutral-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 disabled:cursor-not-allowed disabled:opacity-50",
			className,
		)}
		ref={ref}
		{...props}
	/>
));
Input.displayName = "Input";

export const Select = React.forwardRef<
	HTMLSelectElement,
	React.ComponentProps<"select">
>(({ className, ...props }, ref) => (
	<select
		className={cn(
			"h-9 rounded-lg border border-neutral-200 bg-white px-2.5 text-sm focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20",
			className,
		)}
		ref={ref}
		{...props}
	/>
));
Select.displayName = "Select";
