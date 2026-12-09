import { FolderSectionRoute } from "@/components/messages/folder-section-route";
import { trashFolderConfig } from "@/components/messages/message-folder-configs";

export default function Page() {
	return <FolderSectionRoute config={trashFolderConfig} />;
}
