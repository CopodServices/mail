import { Dialog as Kobalte } from "@kobalte/core/dialog";
import { X } from "lucide-solid";
import { type ComponentProps, type JSX, splitProps } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { cn } from "@/lib/utils";

export const Dialog = Kobalte;
export const DialogTrigger = Kobalte.Trigger;

export function DialogContent(
	props: ComponentProps<typeof Kobalte.Content> & {
		closeLabel?: string;
		overlayClass?: string;
		closeClass?: string;
		children?: JSX.Element;
	},
) {
	const { t } = useLanguage();
	const [local, rest] = splitProps(props, [
		"class",
		"children",
		"closeLabel",
		"overlayClass",
		"closeClass",
	]);
	return (
		<Kobalte.Portal>
			<Kobalte.Overlay
				class={cn(
					"dialog-overlay fixed inset-0 z-50 bg-black/35",
					local.overlayClass,
				)}
			/>
			<Kobalte.Content
				class={cn(
					"dialog-content fixed left-1/2 top-1/2 z-50 w-[min(520px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-6 shadow-xl",
					local.class,
				)}
				{...rest}
			>
				{local.children}
				<Kobalte.CloseButton
					class={cn(
						"absolute right-4 top-4 rounded-full p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900",
						local.closeClass,
					)}
				>
					<X class="h-4 w-4" />
					<span class="sr-only">
						{local.closeLabel ?? t("navigation.close")}
					</span>
				</Kobalte.CloseButton>
			</Kobalte.Content>
		</Kobalte.Portal>
	);
}

export function DialogHeader(props: JSX.HTMLAttributes<HTMLDivElement>) {
	const [local, rest] = splitProps(props, ["class"]);
	return <div class={cn("mb-5 space-y-1.5", local.class)} {...rest} />;
}

export function DialogTitle(props: ComponentProps<typeof Kobalte.Title>) {
	const [local, rest] = splitProps(props, ["class"]);
	return (
		<Kobalte.Title
			class={cn("text-lg font-semibold text-neutral-900", local.class)}
			{...rest}
		/>
	);
}

export function DialogDescription(
	props: ComponentProps<typeof Kobalte.Description>,
) {
	const [local, rest] = splitProps(props, ["class"]);
	return (
		<Kobalte.Description
			class={cn("text-sm text-neutral-500", local.class)}
			{...rest}
		/>
	);
}
