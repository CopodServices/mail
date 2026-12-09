import { useLanguage } from "@/components/language-provider";
import { saveColumnWidth } from "./column-width-preferences";
import { useSidebar } from "./sidebar-state";
import { ResizeHandle } from "./ui/resize-handle";

export function SidebarResizeBoundary() {
	const { t } = useLanguage();
	const sidebar = useSidebar();
	let startWidth = sidebar.width;
	let resizedWidth = sidebar.width;

	// Hidden on phones, where the sidebar is a fixed icon rail and the handle would swallow touch scrolls.
	return (
		<div class="hidden md:block">
			<ResizeHandle
				label={t("layout.resizeMenu")}
				onResizeStart={() => {
					startWidth = sidebar.width;
					resizedWidth = sidebar.width;
				}}
				onResize={(delta) => {
					if (sidebar.minimal) return;
					resizedWidth = Math.max(
						200,
						Math.min(480, window.innerWidth - 570, startWidth + delta),
					);
					sidebar.setWidth(resizedWidth);
				}}
				onResizeEnd={() =>
					saveColumnWidth(sidebar.userId, "sidebar", resizedWidth)
				}
			/>
		</div>
	);
}
