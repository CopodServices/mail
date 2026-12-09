import { useLocation, useNavigate } from "@solidjs/router";
import { lazy, Show } from "solid-js";
import { useCompose } from "@/components/compose/compose-context";

// The composer carries the rich-text editor and the HTML sanitizer, which the
// app only needs once a draft is opened. Loading it on demand keeps that stack
// out of every page's initial bundle instead of shipping it with the layout.
const ComposeForm = lazy(() =>
	import("@/components/compose/compose-form").then((module) => ({
		default: module.ComposeForm,
	})),
);

export function FloatingComposer() {
	const compose = useCompose();
	const location = useLocation();
	const navigate = useNavigate();
	return (
		<Show when={compose.open}>
			{/* Keyed on the draft so opening another one starts a fresh form. */}
			<Show when={compose.draftId ?? "new"} keyed>
				{(key) => (
					<ComposeForm
						mode="popup"
						draftIdToLoad={key === "new" ? null : key}
						onClose={() => {
							compose.closeComposer();
							if (/^\/drafts\/[^/]+\/?$/.test(location.pathname))
								navigate("/drafts", { replace: true });
						}}
					/>
				)}
			</Show>
		</Show>
	);
}
