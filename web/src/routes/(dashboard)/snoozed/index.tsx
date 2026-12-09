import { FolderSectionRoute } from "@/components/messages/folder-section-route";
import { snoozedFolderConfig } from "@/components/messages/message-folder-configs";

export default function Page() {
	return <FolderSectionRoute config={snoozedFolderConfig} />;
}
