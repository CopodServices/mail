import { useSearchParams } from "@solidjs/router";
import { FolderSectionRoute } from "@/components/messages/folder-section-route";
import { useCustomFolderConfig } from "@/components/messages/use-custom-folder-config";

export default function FoldersPage() {
	const [params] = useSearchParams();
	const config = useCustomFolderConfig(() =>
		typeof params.folder === "string" ? params.folder : "",
	);
	return <FolderSectionRoute config={config()} />;
}
