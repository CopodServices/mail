import { useLocation } from "@solidjs/router";
import clsx from "clsx";
import { ChevronUp } from "lucide-solid";
import { createEffect, createSignal, type JSX, on, onCleanup } from "solid-js";
import { useIsMobile } from "./sidebar-mobile-utils";

type SectionNavSheetProps = {
	label: string;
	title: string;
	children: JSX.Element;
	class?: string;
};

// Inline column from md up; on phones a bottom sheet opened from a floating pill showing the current section.
export function SectionNavSheet(props: SectionNavSheetProps) {
	const mobile = useIsMobile();
	const location = useLocation();
	const [open, setOpen] = createSignal(false);
	const hidden = () => mobile() && !open();

	createEffect(
		on([() => location.pathname, mobile], () => {
			setOpen(false);
		}),
	);

	createEffect(() => {
		if (!open()) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") setOpen(false);
		};
		window.addEventListener("keydown", onKeyDown);
		onCleanup(() => window.removeEventListener("keydown", onKeyDown));
	});

	return (
		<>
			<button
				type="button"
				onClick={() => setOpen(true)}
				aria-haspopup="dialog"
				aria-expanded={open()}
				class="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg md:hidden"
			>
				<span class="max-w-[60vw] truncate">{props.label}</span>
				<ChevronUp size={16} aria-hidden="true" />
			</button>
			<div
				onClick={() => setOpen(false)}
				aria-hidden="true"
				class={clsx(
					"fixed inset-0 z-[100] bg-black/40 transition-opacity duration-200 ease-out motion-reduce:transition-none md:hidden",
					open() ? "opacity-100" : "pointer-events-none opacity-0",
				)}
			/>
			<aside
				role={mobile() ? "dialog" : undefined}
				aria-label={props.title}
				aria-hidden={hidden()}
				prop:inert={hidden()}
				class={clsx(
					"fixed inset-x-0 bottom-0 z-[110] max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-3xl bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl transition-transform duration-300 ease-out motion-reduce:transition-none",
					"md:static md:z-auto md:max-h-none md:translate-y-0 md:overflow-visible md:rounded-none md:bg-transparent md:pb-0 md:shadow-none",
					open() ? "translate-y-0" : "translate-y-full",
					props.class,
				)}
			>
				<div
					class="flex justify-center pt-3 md:hidden"
					onClick={() => setOpen(false)}
				>
					<span class="h-1.5 w-10 rounded-full bg-neutral-300" />
				</div>
				{props.children}
			</aside>
		</>
	);
}
