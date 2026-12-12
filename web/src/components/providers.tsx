import { type ParentProps, Show } from "solid-js";
import { BrandingProvider } from "@/components/branding-provider";
import { NewMessagePopup } from "@/components/new-message-popup";
import { ThemeSync } from "@/components/theme-sync";
import { Toaster } from "@/components/ui/toaster";
import { useMessagePolling } from "@/hooks/use-message-polling";

export function Providers(props: ParentProps) {
	const realtime = useMessagePolling();

	return (
		<BrandingProvider>
			{props.children}
			<ThemeSync />
			{/* One corner for everything that announces itself, so none overlap. */}
			<div class="pointer-events-none fixed right-5 top-5 z-[140] flex w-[min(380px,calc(100vw-40px))] flex-col gap-3">
				<Show when={realtime.notification()}>
					{(notification) => (
						<NewMessagePopup
							notification={notification()}
							onDismiss={realtime.dismissNotification}
						/>
					)}
				</Show>
				<Toaster />
			</div>
		</BrandingProvider>
	);
}
