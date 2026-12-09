import { createEffect, on } from "solid-js";
import { useCompose } from "@/components/compose/compose-context";

export function OpenDraftOnRoute(props: { draftId: string }) {
	const compose = useCompose();
	let opened: string | null = null;

	createEffect(
		on(
			() => props.draftId,
			(draftId) => {
				if (opened === draftId) return;
				opened = draftId;
				compose.openDraftComposer(draftId);
			},
		),
	);

	return null;
}
