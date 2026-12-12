import { cva, type VariantProps } from "class-variance-authority";
import { type JSX, splitProps } from "solid-js";

export const buttonVariants = cva(
	"inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-[color,background-color,border-color,transform] active:scale-[0.94] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
	{
		variants: {
			variant: {
				default: "bg-blue-600 text-white hover:bg-blue-700",
				outline: "border border-neutral-200 bg-white hover:bg-neutral-100",
				ghost: "hover:bg-neutral-100",
				destructive: "bg-red-600 text-white hover:bg-red-700",
			},
			size: {
				default: "h-10 px-6 py-2 rounded-xl",
				sm: "h-8 rounded-lg px-3 text-xs",
				lg: "h-11 rounded-xl px-8",
				roundedSM: "rounded-full p-2 text-xs",
			},
		},
		defaultVariants: {
			variant: "default",
			size: "default",
		},
	},
);

type ButtonProps = JSX.ButtonHTMLAttributes<HTMLButtonElement> &
	VariantProps<typeof buttonVariants>;

export function Button(props: ButtonProps) {
	const [local, rest] = splitProps(props, ["class", "variant", "size"]);
	return (
		<button
			class={buttonVariants({
				variant: local.variant,
				size: local.size,
				class: local.class,
			})}
			{...rest}
		/>
	);
}
