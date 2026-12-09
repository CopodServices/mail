import { useLocation } from "@solidjs/router";
import {
	Archive,
	CalendarClock,
	Clock,
	FileText,
	Folder,
	Inbox,
	MailPlus,
	Plus,
	Send,
	ShieldAlert,
	Star,
	Trash2,
} from "lucide-solid";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	onCleanup,
	onMount,
	Show,
} from "solid-js";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMessageCounts } from "@/hooks/use-message-counts";
import {
	createFolder as createMailboxFolder,
	fetchFolders,
} from "@/lib/api/endpoints";
import { folderColorKeys } from "@/lib/folders/color-keys";
import {
	DEFAULT_FOLDER_COLOR,
	FOLDER_COLOR_OPTIONS,
} from "@/lib/folders/colors";
import type { FolderColor } from "@/lib/folders/types";
import type { TranslationKey } from "@/lib/i18n/types";
import { folderListHref } from "@/lib/mail-routes";
import { NavItem } from "./components-nav";
import type { NavLink } from "./components-nav-types";
import type { CustomFolder } from "./dashboard-nav-types";
import {
	getFolderBadgeCount,
	moveMessagesToCustomFolder,
	moveMessagesToSystemFolder,
} from "./dashboard-nav-utils";
import { useLanguage } from "./language-provider";
import { NavSectionHeader, useSectionOpen } from "./nav-section-header";
import { ReorderableList } from "./reorderable-list";
import { readStorage, writeStorage } from "./reorderable-list-utils";
import { SidebarFooter } from "./sidebar-footer";
import { SidebarHeader } from "./sidebar-header";
import { SidebarScaffold } from "./sidebar-scaffold";
import { useSidebar } from "./sidebar-state";

const links = [
	{
		href: "/compose",
		labelKey: "navigation.compose",
		icon: MailPlus,
		primary: true,
	},
	{
		href: "/inbox",
		labelKey: "navigation.inbox",
		icon: Inbox,
		preloadMessages: true,
	},
	{
		href: "/starred",
		labelKey: "navigation.starred",
		icon: Star,
		preloadMessages: true,
	},
	{
		href: "/snoozed",
		labelKey: "navigation.snoozed",
		icon: Clock,
		preloadMessages: true,
	},
	{
		href: "/sent",
		labelKey: "navigation.sent",
		icon: Send,
		preloadMessages: true,
	},
	{
		href: "/scheduled",
		labelKey: "navigation.scheduled",
		icon: CalendarClock,
		preloadMessages: true,
	},
	{
		href: "/drafts",
		labelKey: "navigation.drafts",
		icon: FileText,
		preloadMessages: true,
	},
	{
		href: "/archived",
		labelKey: "navigation.archived",
		icon: Archive,
		preloadMessages: true,
	},
	{
		href: "/spam",
		labelKey: "navigation.spam",
		icon: ShieldAlert,
		preloadMessages: true,
	},
	{
		href: "/trash",
		labelKey: "navigation.trash",
		icon: Trash2,
		preloadMessages: true,
	},
] satisfies (Omit<NavLink, "label"> & { labelKey: TranslationKey })[];

// Drafts, Archived, Spam and Trash start tucked under "More...".
const MORE_LINK_HREFS = ["/drafts", "/archived", "/spam", "/trash"];
const MAX_VISIBLE_FOLDERS = 3;
const MORE_OPEN_KEY = "copod:nav:more-open";
const FOLDERS_OPEN_KEY = "copod:nav:folders-open";

function NavToggle(props: {
	expanded: boolean;
	onClick: () => void;
	collapsedLabel?: string;
	expandedLabel?: string;
}) {
	const { t } = useLanguage();
	return (
		<button
			type="button"
			onClick={props.onClick}
			aria-expanded={props.expanded}
			class="flex h-9 w-full items-center rounded-r-full pl-[52px] text-left text-sm text-neutral-700 transition-colors hover:bg-stone-200/60 max-md:min-h-11 max-md:pl-14 max-md:text-base"
		>
			{props.expanded
				? (props.expandedLabel ?? t("navigation.less"))
				: (props.collapsedLabel ?? t("navigation.more"))}
		</button>
	);
}

export function DashboardNav(props: { class?: string }) {
	const { t } = useLanguage();
	const sidebar = useSidebar();
	const location = useLocation();
	const [moreOpen, setMoreOpen] = createSignal(false);
	const [foldersOpen, setFoldersOpen] = createSignal(false);
	const [foldersSectionOpen, toggleFoldersSection] = useSectionOpen(
		"copod:nav:folders-section-open",
	);
	const mailbox = useSelectedMailbox();
	const { counts } = useMessageCounts(
		() => mailbox.selectedMailbox?.id,
		() => !mailbox.isLoading,
	);
	const [folders, setFolders] = createSignal<CustomFolder[]>([]);
	const [newFolderName, setNewFolderName] = createSignal("");
	const [newFolderColor, setNewFolderColor] =
		createSignal<FolderColor>(DEFAULT_FOLDER_COLOR);
	const [addingFolder, setAddingFolder] = createSignal(false);
	const [folderDialogOpen, setFolderDialogOpen] = createSignal(false);
	const linksWithCounts = createMemo((): NavLink[] =>
		links
			.filter(
				(link) =>
					link.href !== "/scheduled" || counts().folders.scheduled.total > 0,
			)
			.map(({ labelKey, ...rest }): NavLink => {
				const link = { ...rest, label: t(labelKey) };
				const folders = counts().folders;
				if (link.href === "/inbox") {
					return { ...link, count: getFolderBadgeCount("inbox", folders) };
				}
				if (link.href === "/starred") {
					return { ...link, count: getFolderBadgeCount("starred", folders) };
				}
				if (link.href === "/snoozed") {
					return { ...link, count: getFolderBadgeCount("snoozed", folders) };
				}
				if (link.href === "/sent") {
					return { ...link, count: getFolderBadgeCount("sent", folders) };
				}
				if (link.href === "/scheduled") {
					return { ...link, count: folders.scheduled.total };
				}
				if (link.href === "/drafts") {
					return { ...link, count: getFolderBadgeCount("drafts", folders) };
				}
				if (link.href === "/archived") {
					return {
						...link,
						count: getFolderBadgeCount("archived", folders),
						onMessageDrop: (messageIds: string[]) =>
							void moveMessagesToSystemFolder(messageIds, "archive"),
					};
				}
				if (link.href === "/spam") {
					return {
						...link,
						count: getFolderBadgeCount("spam", folders),
						onMessageDrop: (messageIds: string[]) =>
							void moveMessagesToSystemFolder(messageIds, "spam"),
					};
				}
				if (link.href === "/trash") {
					return {
						...link,
						count: getFolderBadgeCount("trash", folders),
						onMessageDrop: (messageIds: string[]) =>
							void moveMessagesToSystemFolder(messageIds, "trash"),
					};
				}
				return link;
			}),
	);

	onMount(() => {
		setMoreOpen(readStorage(MORE_OPEN_KEY, false));
		setFoldersOpen(readStorage(FOLDERS_OPEN_KEY, false));
	});

	function toggleMore() {
		writeStorage(MORE_OPEN_KEY, !moreOpen());
		setMoreOpen(!moreOpen());
	}

	function toggleFolders() {
		writeStorage(FOLDERS_OPEN_KEY, !foldersOpen());
		setFoldersOpen(!foldersOpen());
	}

	// Folder links carry their id in the query string, so an exact query match wins.
	const isActiveHref = (href: string) => {
		const [path, query] = href.split("?");
		if (query)
			return location.pathname === path && location.search === `?${query}`;
		return (
			location.pathname === path || location.pathname.startsWith(`${path}/`)
		);
	};
	const composeLink = () =>
		linksWithCounts().find((link) => link.href === "/compose");
	const mainLinks = () =>
		linksWithCounts().filter(
			(link) =>
				link.href !== "/compose" && !MORE_LINK_HREFS.includes(link.href!),
		);
	const moreLinks = () =>
		linksWithCounts().filter((link) => MORE_LINK_HREFS.includes(link.href!));
	// The icon rail has no room for text toggles. When collapsed, the page you are on stays listed on its own.
	const showAllMoreLinks = () => sidebar.minimal || moreOpen();
	const foldersOverflow = () =>
		!sidebar.minimal && folders().length > MAX_VISIBLE_FOLDERS;

	createEffect(() => {
		const mailboxId = mailbox.selectedMailbox?.id;
		if (!mailboxId) {
			setFolders([]);
			return;
		}

		let cancelled = false;
		onCleanup(() => {
			cancelled = true;
		});
		fetchFolders(mailboxId)
			.then((items) => {
				if (cancelled) return;
				setFolders(
					items
						.filter((item) => item.kind === "custom")
						.map((item) => ({
							id: item.id,
							name: item.name,
							color: item.color ?? DEFAULT_FOLDER_COLOR,
						})),
				);
			})
			.catch(() => {
				if (!cancelled) setFolders([]);
			});
	});

	async function createFolder(event: SubmitEvent) {
		event.preventDefault();
		const mailboxId = mailbox.selectedMailbox?.id;
		if (!mailboxId || !newFolderName().trim()) return;

		setAddingFolder(true);
		try {
			const created = await createMailboxFolder(
				mailboxId,
				newFolderName(),
				newFolderColor(),
			);
			const folder: CustomFolder = {
				id: created.id,
				name: created.name,
				color: created.color ?? newFolderColor(),
			};
			setFolders((items) =>
				[...items, folder].sort((a, b) => a.name.localeCompare(b.name)),
			);
			setNewFolderName("");
			setNewFolderColor(DEFAULT_FOLDER_COLOR);
			setFolderDialogOpen(false);
		} finally {
			setAddingFolder(false);
		}
	}

	return (
		<SidebarScaffold
			class={props.class}
			header={<SidebarHeader href="/inbox" />}
			footer={<SidebarFooter />}
		>
			<Show when={composeLink()}>
				{(link) => <NavItem labelClass="font-medium" link={link()} />}
			</Show>
			<Show when={sidebar.minimal}>
				<hr class="mx-6 my-2 border-neutral-200/70" />
			</Show>
			<ReorderableList
				storageKey="copod:nav:layout"
				enabled={!sidebar.minimal}
				lists={[
					{
						id: "main",
						items: mainLinks().map((link) => ({
							id: link.href!,
							render: () => <NavItem link={link} />,
						})),
					},
					{
						id: "more",
						before: sidebar.minimal ? undefined : (
							<NavToggle expanded={moreOpen()} onClick={toggleMore} />
						),
						visibleIds: (ordered) =>
							showAllMoreLinks()
								? ordered
								: ordered.filter((id) => isActiveHref(id)),
						items: moreLinks().map((link) => ({
							id: link.href!,
							render: () => <NavItem link={link} />,
						})),
					},
				]}
			/>
			<Show when={sidebar.minimal}>
				<hr class="mx-6 my-2 border-neutral-200/70" />
			</Show>
			<Show when={!sidebar.minimal}>
				<NavSectionHeader
					label={t("navigation.folders")}
					open={foldersSectionOpen()}
					onToggle={toggleFoldersSection}
				>
					<Show when={mailbox.selectedMailbox}>
						<Dialog
							open={folderDialogOpen()}
							onOpenChange={setFolderDialogOpen}
						>
							<DialogTrigger
								class="flex h-7 w-7 items-center justify-center rounded-lg text-neutral-500 hover:bg-blue-50 hover:text-blue-700"
								aria-label={t("navigation.createFolder")}
							>
								<Plus class="h-4 w-4" />
							</DialogTrigger>
							<DialogContent>
								<DialogHeader>
									<DialogTitle>{t("navigation.createFolder")}</DialogTitle>
									<DialogDescription>
										{t("navigation.folderDescription")}
									</DialogDescription>
								</DialogHeader>
								<form onSubmit={createFolder} class="space-y-4">
									<div class="space-y-2">
										<Label for="folderName">{t("navigation.folderName")}</Label>
										<Input
											id="folderName"
											value={newFolderName()}
											onInput={(event) =>
												setNewFolderName(event.currentTarget.value)
											}
											placeholder={t("navigation.folderExample")}
											autofocus
										/>
									</div>
									<div class="space-y-2">
										<Label>{t("navigation.color")}</Label>
										<div
											class="flex flex-wrap gap-2"
											role="radiogroup"
											aria-label={t("navigation.folderColor")}
										>
											<For each={FOLDER_COLOR_OPTIONS}>
												{(option) => (
													<button
														type="button"
														role="radio"
														aria-checked={newFolderColor() === option.value}
														aria-label={t(folderColorKeys[option.value])}
														title={t(folderColorKeys[option.value])}
														onClick={() => setNewFolderColor(option.value)}
														class={`h-8 w-8 rounded-full border-2 transition-transform hover:scale-110 ${
															newFolderColor() === option.value
																? "border-neutral-900 ring-2 ring-neutral-300 ring-offset-2"
																: "border-transparent"
														}`}
														style={{ "background-color": option.value }}
													/>
												)}
											</For>
										</div>
									</div>
									<Button
										type="submit"
										disabled={addingFolder() || !newFolderName().trim()}
									>
										{addingFolder()
											? t("navigation.creating")
											: t("navigation.createFolder")}
									</Button>
								</form>
							</DialogContent>
						</Dialog>
					</Show>
				</NavSectionHeader>
			</Show>

			<Show
				when={
					!sidebar.minimal && foldersSectionOpen() && folders().length === 0
				}
			>
				<div class="px-4 py-1.5 text-xs text-neutral-500">
					{t("navigation.noFolders")}
				</div>
			</Show>
			<Show when={sidebar.minimal || foldersSectionOpen()}>
				<ReorderableList
					storageKey="copod:nav:layout:folders"
					enabled={!sidebar.minimal}
					lists={[
						{
							id: "folders",
							visibleIds: (ordered) => {
								if (!foldersOverflow() || foldersOpen()) return ordered;
								const first = ordered.slice(0, MAX_VISIBLE_FOLDERS);
								const active = ordered
									.slice(MAX_VISIBLE_FOLDERS)
									.find((id) => isActiveHref(folderListHref(id)));
								return active ? [...first, active] : first;
							},
							items: folders().map((folder) => ({
								id: folder.id,
								render: () => (
									<NavItem
										wrap
										link={{
											href: folderListHref(folder.id),
											label: folder.name,
											icon: Folder,
											preloadMessages: true,
											iconColor: folder.color,
											count: counts().customFolders[folder.id]?.unread,
											onMessageDrop: (messageIds: string[]) =>
												void moveMessagesToCustomFolder(messageIds, folder.id),
										}}
									/>
								),
							})),
						},
					]}
				/>
			</Show>
			<Show when={foldersSectionOpen() && foldersOverflow()}>
				<NavToggle expanded={foldersOpen()} onClick={toggleFolders} />
			</Show>
		</SidebarScaffold>
	);
}
