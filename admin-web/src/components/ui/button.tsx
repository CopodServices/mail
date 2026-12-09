import { cva, type VariantProps } from "class-variance-authority";
import { type JSX, splitProps } from "solid-js";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
	"inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
	{
		variants: {
			variant: {
				default: "bg-blue-600 text-white hover:bg-blue-700",
				outline:
					"border border-neutral-200 bg-white text-neutral-800 hover:bg-neutral-50",
				ghost: "text-neutral-700 hover:bg-neutral-100",
				destructive: "bg-red-600 text-white hover:bg-red-700",
			},
			size: {
				default: "h-9 px-4",
				sm: "h-8 px-3 text-xs",
				icon: "h-8 w-8",
			},
		},
		defaultVariants: { variant: "default", size: "default" },
	},
);

type ButtonProps = JSX.ButtonHTMLAttributes<HTMLButtonElement> &
	VariantProps<typeof buttonVariants>;

export function Button(props: ButtonProps) {
	const [local, rest] = splitProps(props, ["class", "variant", "size", "type"]);
	return (
		<button
			type={local.type ?? "button"}
			class={cn(
				buttonVariants({ variant: local.variant, size: local.size }),
				local.class,
			)}
			{...rest}
		/>
	);
}
