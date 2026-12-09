import { type ParentProps, Show } from "solid-js";
import { BrandingProvider } from "@/components/branding-provider";
import { NewMessagePopup } from "@/components/new-message-popup";
import { ThemeSync } from "@/components/theme-sync";
import { useMessagePolling } from "@/hooks/use-message-polling";

export function Providers(props: ParentProps) {
	const realtime = useMessagePolling();

	return (
		<BrandingProvider>
			{props.children}
			<ThemeSync />
			<Show when={realtime.notification()}>
				{(notification) => (
					<NewMessagePopup
						notification={notification()}
						onDismiss={realtime.dismissNotification}
					/>
				)}
			</Show>
		</BrandingProvider>
	);
}
