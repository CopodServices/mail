import { Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { leaving, toast } from "@/lib/toast";

export function Toaster() {
	const { t } = useLanguage();
	return (
		<div
			role="status"
			aria-live="polite"
			class="pointer-events-none fixed inset-x-0 bottom-6 z-[140] flex justify-center px-4"
		>
			<Show when={toast()}>
				{(current) => (
					<div
						class={`rounded-lg bg-neutral-900 px-4 py-3 text-sm font-medium text-white shadow-lg ${leaving() ? "toast-leave" : "toast-enter"}`}
					>
						{t(current().key)}
					</div>
				)}
			</Show>
		</div>
	);
}
