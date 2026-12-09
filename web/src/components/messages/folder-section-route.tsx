import { useSearchParams } from "@solidjs/router";
import { type Accessor, type JSX, lazy, Show, Suspense } from "solid-js";
import { MessageDetailSkeleton } from "@/components/page-skeletons";
import { MessageFolderPage } from "./message-folder-page";
import { MessageSplitLayout } from "./message-split-layout";
import type { MessageFolderConfig } from "./types";

// The reading stack (conversation thread, attachments and the HTML sanitizer)
// is heavy and only needed once a message is opened, so it loads on demand
// instead of shipping with every folder list.
const MessageDetailView = lazy(() =>
	import("./message-detail/message-detail-view").then((module) => ({
		default: module.MessageDetailView,
	})),
);

type Props = {
	config: MessageFolderConfig;
	/** Rendered when no message is selected. Defaults to the folder list. */
	renderList?: () => JSX.Element;
	/** Rendered in the reading pane when a message is selected. Defaults to the detail view. */
	renderDetail?: (messageId: Accessor<string>) => JSX.Element;
};

/**
 * A mail folder route. The bundle is static, so the selected message travels
 * in the query string (?message=) and the whole view is client-side.
 */
export function FolderSectionRoute(props: Props) {
	const [params] = useSearchParams();
	const messageId = () =>
		typeof params.message === "string" && params.message
			? params.message
			: undefined;
	return (
		<MessageSplitLayout config={props.config} selectedMessageId={messageId()}>
			<Show
				when={messageId()}
				fallback={
					props.renderList ? (
						props.renderList()
					) : (
						<MessageFolderPage config={props.config} />
					)
				}
			>
				{(id) =>
					props.renderDetail ? (
						props.renderDetail(id)
					) : (
						<Suspense fallback={<MessageDetailSkeleton />}>
							<MessageDetailView messageId={id()} />
						</Suspense>
					)
				}
			</Show>
		</MessageSplitLayout>
	);
}
