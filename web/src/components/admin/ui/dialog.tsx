import { Dialog as Kobalte } from "@kobalte/core/dialog";
import { X } from "lucide-solid";
import { type JSX, splitProps } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { cn } from "@/lib/utils";

export function Dialog(props: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	children: JSX.Element;
}) {
	return (
		<Kobalte open={props.open} onOpenChange={props.onOpenChange}>
			{props.children}
		</Kobalte>
	);
}

export function DialogContent(props: {
	class?: string;
	children: JSX.Element;
}) {
	const { t } = useLanguage();
	return (
		<Kobalte.Portal>
			<Kobalte.Overlay class="dialog-overlay fixed inset-0 z-50 bg-black/35" />
			<div class="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4">
				<Kobalte.Content
					class={cn(
						"dialog-content pointer-events-auto relative max-h-[calc(100dvh-32px)] w-[min(480px,100%)] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl",
						props.class,
					)}
				>
					{props.children}
					<Kobalte.CloseButton class="absolute end-4 top-4 rounded-full p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900">
						<X class="h-4 w-4" />
						<span class="sr-only">{t("admin.common.close")}</span>
					</Kobalte.CloseButton>
				</Kobalte.Content>
			</div>
		</Kobalte.Portal>
	);
}

export function DialogTitle(props: { class?: string; children: JSX.Element }) {
	return (
		<Kobalte.Title
			class={cn("text-lg font-semibold text-neutral-900", props.class)}
		>
			{props.children}
		</Kobalte.Title>
	);
}

export function DialogDescription(props: {
	class?: string;
	children: JSX.Element;
}) {
	return (
		<Kobalte.Description
			as="div"
			class={cn("mt-1 text-sm text-neutral-500", props.class)}
		>
			{props.children}
		</Kobalte.Description>
	);
}

export function DialogFooter(props: JSX.HTMLAttributes<HTMLDivElement>) {
	const [local, rest] = splitProps(props, ["class"]);
	return (
		<div class={cn("mt-6 flex justify-end gap-2", local.class)} {...rest} />
	);
}
