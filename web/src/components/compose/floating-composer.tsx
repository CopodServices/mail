import { useLocation, useNavigate } from "@solidjs/router";
import { For, lazy, Show } from "solid-js";
import { useCompose } from "@/components/compose/compose-context";

// The composer carries the rich-text editor and the HTML sanitizer, which the
// app only needs once a draft is opened. Loading it on demand keeps that stack
// out of every page's initial bundle instead of shipping it with the layout.
const ComposeForm = lazy(() =>
	import("@/components/compose/compose-form").then((module) => ({
		default: module.ComposeForm,
	})),
);

/** The row of compose windows along the bottom of the screen. */
export function FloatingComposer() {
	const compose = useCompose();
	const location = useLocation();
	const navigate = useNavigate();
	return (
		<Show when={compose.windows.length > 0}>
			{/* No transform here: an expanded window positions itself on the screen. */}
			<div class="pointer-events-none fixed bottom-0 right-8 z-40 flex flex-row-reverse items-end gap-3 max-md:right-2">
				<For each={compose.windows}>
					{(item) => (
						<ComposeForm
							mode="popup"
							window={item}
							draftIdToLoad={item.loadDraftId}
							onClose={() => {
								compose.closeComposer(item.key);
								if (/^\/drafts\/[^/]+\/?$/.test(location.pathname))
									navigate("/drafts", { replace: true });
							}}
						/>
					)}
				</For>
			</div>
		</Show>
	);
}
