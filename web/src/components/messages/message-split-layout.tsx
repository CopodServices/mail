import {
	createEffect,
	createMemo,
	createSignal,
	on,
	onCleanup,
	onMount,
	children as resolveChildren,
	Show,
} from "solid-js";
import {
	readColumnWidth,
	readInitialColumnWidth,
	saveColumnWidth,
} from "@/components/column-width-preferences";
import { useLanguage } from "@/components/language-provider";
import { useSidebar } from "@/components/sidebar-state";
import { ResizeHandle } from "@/components/ui/resize-handle";
import { BulkMessageSelectionPane } from "./bulk-message-selection-pane";
import { MessageDetailNavigationProvider } from "./message-detail-navigation";
import { MessageFolderPage } from "./message-folder-page";
import { MessageListVisibilityContext } from "./message-list-visibility";
import {
	readInitialMessageListVisible,
	saveMessageListVisible,
} from "./message-list-visibility-utils";
import type { MessageSplitLayoutProps, SelectedMessage } from "./types";
import { useTwoColumnReading } from "./use-two-column-reading";

export function MessageSplitLayout(props: MessageSplitLayoutProps) {
	const resolved = resolveChildren(() => props.children);
	const [selectedMessages, setSelectedMessages] = createSignal<
		SelectedMessage[]
	>([]);
	const [listWidth, setListWidth] = createSignal(360);
	const [widthReady, setWidthReady] = createSignal(false);
	const [containerWidth, setContainerWidth] = createSignal(0);
	const [manualListVisible, setManualListVisible] = createSignal(true);
	const [twoColumnReading] = useTwoColumnReading();
	let container: HTMLDivElement | undefined;
	let startWidth = listWidth();
	let resizedWidth = listWidth();
	const { t } = useLanguage();
	const sidebar = useSidebar();
	const assistantOpen = false;
	const listVisible = () =>
		twoColumnReading() && !assistantOpen && manualListVisible();
	const renderedListWidth = createMemo(() =>
		Math.max(250, Math.min(listWidth(), (containerWidth() || 1000) - 280)),
	);

	onMount(() => {
		setListWidth(readInitialColumnWidth("message-list", 360, 250, 1200));
		setManualListVisible(readInitialMessageListVisible());
		const frame = requestAnimationFrame(() => setWidthReady(true));
		onCleanup(() => cancelAnimationFrame(frame));
	});

	createEffect(() => {
		const userId = sidebar.userId;
		if (!userId) return;
		const savedWidth = readColumnWidth(
			userId,
			"message-list",
			readInitialColumnWidth("message-list", 360, 250, 1200),
			250,
			1200,
		);
		setListWidth(savedWidth);
		saveColumnWidth(userId, "message-list", savedWidth);
	});

	createEffect(
		on(
			() => props.selectedMessageId,
			(selectedMessageId) => {
				if (!selectedMessageId) {
					sidebar.setForcedMinimal(false);
					return;
				}
				const el = container;
				if (!el) return;
				setContainerWidth(el.clientWidth);
				const observer = new ResizeObserver(() =>
					setContainerWidth(el.clientWidth),
				);
				observer.observe(el);
				onCleanup(() => observer.disconnect());
			},
		),
	);

	onCleanup(() => sidebar.setForcedMinimal(false));

	return (
		<Show when={props.selectedMessageId} fallback={resolved()}>
			<div
				ref={container}
				class="h-full min-h-0 overflow-hidden lg:grid lg:transition-[grid-template-columns] lg:ease-in-out motion-reduce:transition-none"
				style={{
					"grid-template-columns": twoColumnReading()
						? `${listVisible() ? renderedListWidth() : 0}px minmax(0,1fr)`
						: "minmax(0,1fr)",
					"transition-duration": widthReady() ? "300ms" : "0ms",
				}}
			>
				<Show when={twoColumnReading()}>
					<aside
						class={`relative hidden min-h-0 min-w-0 overflow-hidden bg-white lg:block ${listVisible() ? "border-r border-neutral-200" : "pointer-events-none"}`}
						aria-hidden={!listVisible()}
						prop:inert={!listVisible()}
					>
						<div
							class={`h-full overflow-hidden transition-transform duration-300 ease-in-out motion-reduce:transition-none ${listVisible() ? "translate-x-0" : "-translate-x-full"}`}
							style={{ width: `${renderedListWidth()}px` }}
						>
							<MessageFolderPage
								config={props.config}
								compact
								selectedMessageId={props.selectedMessageId}
								selection={{
									get selectedMessages() {
										return selectedMessages();
									},
									setSelectedMessages,
								}}
							/>
						</div>
						<ResizeHandle
							label={t("list.resize")}
							onResizeStart={() => {
								startWidth = listWidth();
								resizedWidth = listWidth();
							}}
							onResize={(delta) => {
								const requestedWidth = startWidth + delta;
								sidebar.setForcedMinimal(requestedWidth < 250);
								resizedWidth = Math.max(
									250,
									Math.min(
										requestedWidth,
										Math.max(250, (container?.clientWidth ?? 1000) - 280),
									),
								);
								setListWidth(resizedWidth);
							}}
							onResizeEnd={() =>
								saveColumnWidth(sidebar.userId, "message-list", resizedWidth)
							}
						/>
					</aside>
				</Show>
				<MessageListVisibilityContext.Provider
					value={{
						get visible() {
							return listVisible();
						},
						toggle: () => {
							const visible = !manualListVisible();
							setManualListVisible(visible);
							saveMessageListVisible(visible);
						},
						get singleColumn() {
							return !twoColumnReading();
						},
						get backHref() {
							return props.config.hrefPrefix;
						},
						get backLabel() {
							return props.config.titleKey
								? t(props.config.titleKey)
								: props.config.title;
						},
					}}
				>
					<MessageDetailNavigationProvider config={props.config}>
						<section class="min-h-0 min-w-0 overflow-hidden bg-white flex flex-col h-full">
							<Show
								when={twoColumnReading() && selectedMessages().length > 0}
								fallback={resolved()}
							>
								<BulkMessageSelectionPane
									folder={props.config.folder}
									selectedMessages={selectedMessages()}
									onClearSelection={() => setSelectedMessages([])}
								/>
							</Show>
						</section>
					</MessageDetailNavigationProvider>
				</MessageListVisibilityContext.Provider>
			</div>
		</Show>
	);
}
