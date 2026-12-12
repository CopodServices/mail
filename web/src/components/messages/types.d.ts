import type { TranslationKey } from "@/lib/i18n/types";
import type { LucideIcon } from "@/lib/icon-types";
import type { JSX, Setter } from "solid-js";
import type { Message, MessageFolder } from "@/hooks/types";
import type { BulkMessageAction } from "@/lib/api/types";

export type MessageFolderConfig = {
	folder: MessageFolder;
	title: string;
	/** Translation keys for built-in folders; custom folders show `title` as typed by the user. */
	titleKey?: TranslationKey;
	emptyText: string;
	emptyTextKey?: TranslationKey;
	hrefPrefix: string;
	folderId?: string;
	icon: LucideIcon;
	headerIcons?: LucideIcon[];
	badgeVariant?: "default" | "secondary" | "outline";
	showRowBadge?: boolean;
};

export type MessageListRowProps = {
	message: Message;
	config: MessageFolderConfig;
	selected: boolean;
	active?: boolean;
	compact?: boolean;
	currentAccountName?: string;
	onSelectedChange: (messageId: string, selected: boolean) => void;
	onMessageAction: (
		messageId: string,
		action: RowMessageAction,
	) => Promise<void>;
	dragMessageIds: string[];
	/** Rows ticked in the list, for a right-click on one of them. */
	selectionCount: number;
	onSelectionAction: (
		action: BulkMessageAction,
		folderId?: string,
	) => Promise<void>;
	onMoveMessage: (
		messageId: string,
		action: BulkMessageAction,
		folderId?: string,
	) => Promise<void>;
};

export type RowMessageAction = "archive" | "trash" | "read" | "unread";

export type MessageListRowActionsProps = {
	message: Message;
	onAction: (action: RowMessageAction) => Promise<void>;
};

export type MessageFolderPageProps = {
	config: MessageFolderConfig;
	compact?: boolean;
	selectedMessageId?: string;
	selection?: MessageSelectionControl;
};

export type MessageSplitLayoutProps = {
	children: JSX.Element;
	config: MessageFolderConfig;
	selectedMessageId?: string;
};

export type MessageListVisibility = {
	visible: boolean;
	toggle: () => void;
	singleColumn: boolean;
	backHref: string;
	backLabel: string;
};

export type BulkMessageToolbarProps = {
	selectedCount: number;
	hasUnreadSelection: boolean;
	hideSelectedCount?: boolean;
	onAction: (action: BulkMessageAction, folderId?: string) => void;
	onClearSelection: () => void;
	pending: boolean;
	/** Folder being listed; archived, spam and trash offer a way back instead of the same move. */
	folder?: MessageFolder;
};

export type SelectedMessage = Pick<Message, "id" | "read">;

type MessageSelectionControl = {
	selectedMessages: SelectedMessage[];
	setSelectedMessages: Setter<SelectedMessage[]>;
};

export type BulkMessageSelectionPaneProps = {
	folder?: MessageFolder;
	selectedMessages: SelectedMessage[];
	onClearSelection: () => void;
};

export type PageRange = {
	start: number;
	end: number;
	total: number;
};

export type EmailPageTitleInput = {
	location: string;
	total: number;
	unread: number;
	emailAddress: string | null;
	/** Set for the Inbox, which shows only the unread count. */
	inbox?: boolean;
};
