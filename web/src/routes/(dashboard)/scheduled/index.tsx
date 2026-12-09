import { FolderSectionRoute } from "@/components/messages/folder-section-route";
import { scheduledFolderConfig } from "@/components/messages/message-folder-configs";

export default function Page() {
	return <FolderSectionRoute config={scheduledFolderConfig} />;
}
