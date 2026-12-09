import type { ParentProps } from "solid-js";
import { DashboardShell } from "@/components/dashboard-shell";
import { SettingsNav } from "@/components/settings/settings-nav";

export default function SettingsLayout(props: ParentProps) {
	return (
		<DashboardShell flush>
			<div class="flex flex-col-reverse justify-end gap-4 min-h-[calc(100dvh-4rem)] bg-inherit md:flex-row md:justify-start">
				<div class="min-w-0 flex-1 pt-4 max-md:px-6 max-md:pb-36">
					<div class="mx-auto w-full max-w-3xl">{props.children}</div>
				</div>
				<SettingsNav />
			</div>
		</DashboardShell>
	);
}
